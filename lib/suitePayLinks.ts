// Pay links for money owed on an existing suite stay (sql/028).
//
// Reception asks for one from the management app — after extending a stay, or
// for any balance still due. The guest pays on /pay/PL-XXXXXX and the amount is
// added to amount_paid on the stay's rooms. Kept free of Twilio/Razorpay
// imports so the money logic can be tested on its own; callers do the I/O.

import { randomInt } from 'crypto';
import { rs } from './suiteAdvance';

export const PAY_LINK_TTL_MINUTES = 60;

export type PayLinkPurpose = 'extension' | 'balance';
export const isPayLinkPurpose = (v: unknown): v is PayLinkPurpose => v === 'extension' || v === 'balance';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const makeLinkCode = () =>
  'PL-' + Array.from({ length: 6 }, () => ALPHABET[randomInt(0, ALPHABET.length)]).join('');
export const isLinkCode = (v: string) => /^PL-[A-Z0-9]{6}$/i.test(v.trim());

type Db = { query: (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount: number | null }> };

const r2 = (n: number) => Math.round(n * 100) / 100;
const day = (iso: string) =>
  new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
  });
const firstName = (name: string) => (name || '').trim().split(/\s+/)[0] || 'there';

/** What a room still owes on its own bill. A row marked paid owes nothing even
 *  if amount_paid was never written (older website bookings). */
export const roomDue = (r: { total_amount: any; amount_paid?: any; payment_status?: string | null }) =>
  r.payment_status === 'paid' || r.payment_status === 'refunded'
    ? 0
    : Math.max(0, r2((Number(r.total_amount) || 0) - (Number(r.amount_paid) || 0)));

// ── SMS (GSM-7: "Rs", never ₹; each fits one 160-character part) ───────────

export function payLinkRequestSms(p: {
  name: string; purpose: PayLinkPurpose; room: string; checkOut: string; amount: number; url: string;
  /** Convenience fee charged on top (0 or absent = none). */
  fee?: number;
}): string {
  const fee = Number(p.fee) > 0 ? ` + ${rs(Number(p.fee))} conv. fee` : '';
  return p.purpose === 'extension'
    ? `TRESSA: Hi ${firstName(p.name)}, Room ${p.room} is extended till ${day(p.checkOut)}.\n` +
        `Pay ${rs(p.amount)}${fee}: ${p.url}\nLink valid 1 hour.`
    : `TRESSA: Hi ${firstName(p.name)}, balance for your stay is ${rs(p.amount)}${fee}.\n` +
        `Pay: ${p.url}\nLink valid 1 hour.`;
}

export function payLinkReceiptSms(p: {
  name: string; purpose: PayLinkPurpose; room: string; checkOut: string; amount: number; invoiceUrl: string;
}): string {
  return p.purpose === 'extension'
    ? `TRESSA: Hi ${firstName(p.name)}, received ${rs(p.amount)}. Room ${p.room} is yours till ${day(p.checkOut)}.\n` +
        `Invoice: ${p.invoiceUrl}`
    : `TRESSA: Hi ${firstName(p.name)}, received ${rs(p.amount)}. Thank you.\nInvoice: ${p.invoiceUrl}`;
}

// ── Reading the stay ───────────────────────────────────────────────────────

/** Every live room of a stay, the target room first. Accepts a group ref or
 *  a single room's booking code (OTA rows carry no group). */
export async function stayRows(db: Db, groupRef: string, lock = false) {
  const { rows } = await db.query(
    `SELECT id, group_ref, booking_code, room_number, room_name, customer_name, customer_phone,
            total_amount, amount_paid, payment_status, status, notes,
            to_char(check_in, 'YYYY-MM-DD') AS check_in, to_char(check_out, 'YYYY-MM-DD') AS check_out
       FROM suite_bookings
      WHERE (group_ref = $1 OR booking_code = $1)
        AND status IN ('confirmed', 'completed')
      ORDER BY room_number ASC
      ${lock ? 'FOR UPDATE' : ''}`,
    [groupRef],
  );
  return rows;
}

// ── Recording a payment ────────────────────────────────────────────────────

export type ApplyResult =
  | { applied: true; link: any; credited: number; surplus: number; rooms: { id: string; room_number: string; credited: number; paid_now: boolean }[] }
  | { applied: false; reason: 'not_a_link' | 'already_paid' };

/**
 * Records a captured Razorpay payment against its pay link. Must run inside a
 * transaction the caller commits. Idempotent: /verify and the webhook (which
 * Razorpay retries for a day) can both call it — only the first one credits
 * the stay. A payment that lands after the link expired, or on a link that was
 * replaced, is still recorded: the guest's money is real.
 *
 * The amount goes to the link's own room first, then to any other room on the
 * stay that still owes, each up to what it owes. Anything left over (an
 * untaxed extra-bed charge, or an overpayment) is returned as `surplus`.
 */
export async function applyLinkPayment(db: Db, orderId: string, paymentId: string | null): Promise<ApplyResult> {
  const claimed = await db.query(
    `UPDATE suite_payment_links
        SET status = 'paid', paid_at = NOW(), razorpay_payment_id = COALESCE($2, razorpay_payment_id)
      WHERE razorpay_order_id = $1 AND status IN ('pending', 'cancelled')
      RETURNING *`,
    [orderId, paymentId],
  );
  if (!claimed.rowCount) {
    const exists = await db.query(`SELECT 1 FROM suite_payment_links WHERE razorpay_order_id = $1`, [orderId]);
    return { applied: false, reason: exists.rowCount ? 'already_paid' : 'not_a_link' };
  }
  const link = claimed.rows[0];

  const rows = await stayRows(db, link.group_ref, true);
  rows.sort((a, b) => Number(b.id === link.booking_id) - Number(a.id === link.booking_id));

  let left = r2(Number(link.amount));
  const rooms: { id: string; room_number: string; credited: number; paid_now: boolean }[] = [];
  for (const r of rows) {
    const due = roomDue(r);
    if (left <= 0 || due <= 0) continue;
    const credit = r2(Math.min(left, due));
    left = r2(left - credit);
    const newPaid = r2((Number(r.amount_paid) || 0) + credit);
    const paidNow = newPaid >= (Number(r.total_amount) || 0) - 0.005;
    await db.query(
      `UPDATE suite_bookings
          SET amount_paid = $2,
              payment_status = CASE WHEN $3 THEN 'paid' ELSE payment_status END,
              notes = concat_ws(' · ', NULLIF(notes, ''), $4::text),
              updated_at = NOW()
        WHERE id = $1`,
      [r.id, newPaid, paidNow, `${credit} paid online via ${link.code}${paymentId ? ` (${paymentId})` : ''}`],
    );
    rooms.push({ id: r.id, room_number: r.room_number, credited: credit, paid_now: paidNow });
  }
  return { applied: true, link, credited: r2(Number(link.amount) - left), surplus: left, rooms };
}
