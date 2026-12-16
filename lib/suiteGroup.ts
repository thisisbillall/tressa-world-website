// Group helpers shared by the invoice route, SMS, verify and webhook. Every
// suite booking belongs to a group (a group of one for a single room), keyed
// by group_ref (guest-facing) / group_id (internal).

import { sendSms } from './twilio';
import { uploadSuiteInvoicePdf, type SuiteInvoiceInput, type SuiteInvoiceLine } from './suiteInvoicePdf';
import { groupMoney } from './suiteAdvance';
import { SUITE_MENU_URL } from './suiteLinks';
import { collectedConvenienceFees } from './convenienceFee';

const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://tressaworld.com').replace(/\/$/, '');

type PoolLike = { query: (sql: string, params: any[]) => Promise<{ rows: any[]; rowCount?: number | null }> };

const inr = (v: string | number) => `Rs.${Math.round(Number(v) || 0).toLocaleString('en-IN')}`;
const fmtDate = (d: string | Date) => {
  try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch { return String(d); }
};

const GROUP_COLUMNS = `
  id, group_id, group_ref, booking_code, room_number, room_name,
  customer_name, customer_phone, customer_email,
  check_in, check_out, nights, guests,
  base_amount, discount_amount, gst_rate, gst_amount, total_amount, amount_paid,
  payment_status, razorpay_order_id, razorpay_payment_id, created_at, invoice_url,
  (to_jsonb(suite_bookings) ->> 'convenience_fee')::numeric AS convenience_fee`;

// Resolve every row of the group that a ref OR a single room code belongs to.
export async function loadGroupRows(pool: PoolLike, refOrCode: string): Promise<any[]> {
  const seed = await pool.query(
    `SELECT group_id, group_ref FROM suite_bookings WHERE group_ref = $1 OR booking_code = $1 LIMIT 1`,
    [refOrCode],
  );
  if (!seed.rows.length) return [];
  const { group_id: groupId, group_ref: groupRef } = seed.rows[0];
  // Bookings keyed in by hand from an OTA carry no group id, only a ref.
  // Cancelled rooms are not part of what the guest is billed for.
  const { rows } = await pool.query(
    `SELECT ${GROUP_COLUMNS} FROM suite_bookings
      WHERE ${groupId ? 'group_id = $1' : '(group_ref = $1 OR booking_code = $1)'}
        AND status <> 'cancelled'
      ORDER BY room_number ASC`,
    [groupId || groupRef || refOrCode],
  );
  return rows;
}

// A DATE column as 'YYYY-MM-DD'. node-postgres hands DATE back as midnight in
// the server's own timezone, so it is read with local getters: toISOString()
// would convert to UTC and, on a server east of UTC (e.g. IST), print the day
// before. A plain string passes through.
function ymd(v: string | Date): string {
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  return String(v).slice(0, 10);
}

/** Convenience fees the guest has paid on this stay (sql/030), for the invoice. */
export function stayConvenienceFees(pool: PoolLike, rows: any[]): Promise<number> {
  const head = rows[0] || {};
  return collectedConvenienceFees(pool, [head.group_ref, head.booking_code], rows);
}

// Build the invoice input (multi-room) from a group's rows. `convenienceFee`
// is what stayConvenienceFees() found (GST-inclusive); 0 shows no fee line.
export function buildInvoiceInputFromRows(rows: any[], convenienceFee = 0): SuiteInvoiceInput {
  const head = rows[0];
  // Rooms on one stay can end on different days (one extended, or a guest who
  // moved), so the stay runs from the earliest arrival to the latest departure.
  const ins = rows.map((r) => ymd(r.check_in)).sort();
  const outs = rows.map((r) => ymd(r.check_out)).sort();
  const stayIn = ins[0];
  const stayOut = outs[outs.length - 1];
  const stayNights = Math.max(1, Math.round((Date.parse(stayOut) - Date.parse(stayIn)) / 86400000));
  const items: SuiteInvoiceLine[] = rows.map((r) => ({
    room_number: r.room_number,
    room_name: r.room_name,
    guests: r.guests,
    base_amount: r.base_amount,
    discount_amount: r.discount_amount,
    gst_rate: r.gst_rate,
    gst_amount: r.gst_amount,
    total_amount: r.total_amount,
  }));
  return {
    group_ref: head.group_ref || head.booking_code,
    customer_name: head.customer_name,
    customer_phone: head.customer_phone,
    customer_email: head.customer_email,
    check_in: stayIn,
    check_out: stayOut,
    nights: stayNights,
    // What has been received so far: the whole stay, or the advance on a
    // reception pay link. The invoice shows the balance against it.
    amount_paid: groupMoney(rows).paid,
    payment_status: head.payment_status,
    razorpay_order_id: head.razorpay_order_id,
    razorpay_payment_id: head.razorpay_payment_id,
    created_at: head.created_at,
    convenience_fee: convenienceFee,
    items,
  };
}

function buildGroupSmsBody(rows: any[], invoiceUrl: string, fee = 0): string {
  const head = rows[0];
  const name = (head.customer_name || '').split(' ')[0] || 'there';
  const money = groupMoney(rows);
  const lines: string[] = [];
  lines.push(`TRESSA: Hi ${name}, your booking is confirmed.`);
  lines.push('');
  lines.push(`Ref: ${head.group_ref}`);
  lines.push(`${fmtDate(head.check_in)} -> ${fmtDate(head.check_out)} (${head.nights} night${head.nights > 1 ? 's' : ''})`);
  lines.push('');
  lines.push(`Room${rows.length > 1 ? `s (${rows.length})` : ''}:`);
  for (const r of rows) lines.push(`- ${r.room_name} #${r.room_number}`);
  lines.push('');
  if (money.partPaid) {
    lines.push(`Advance paid: ${inr(money.paid)}`);
    lines.push(`Balance due at hotel: ${inr(money.balance)}`);
    lines.push(`Total: ${inr(money.total)} (incl. GST)`);
  } else {
    lines.push(`Total paid: ${inr(money.total)} (incl. GST)`);
  }
  if (fee > 0) lines.push(`Convenience fee paid: ${inr(fee)}`);
  lines.push(`Invoice: ${invoiceUrl}`);
  lines.push(`Menu: ${SUITE_MENU_URL}`);
  lines.push('');
  lines.push('Show your ref at reception on arrival. Thank you for choosing TRESSA.');
  return lines.join('\n');
}

// Claim-and-send one confirmation SMS for the whole group. Idempotent: the
// atomic sms_sent_at claim means /verify and the webhook never double-send.
export async function sendSuiteGroupSmsOnce(
  pool: PoolLike,
  groupId: string,
): Promise<{ claimed: boolean; sent?: boolean; error?: string }> {
  // Claim the whole group in one shot.
  const claim = await pool.query(
    `UPDATE suite_bookings SET sms_sent_at = NOW()
      WHERE group_id = $1 AND sms_sent_at IS NULL
      RETURNING id`,
    [groupId],
  );
  if ((claim.rowCount ?? 0) === 0) return { claimed: false };

  const { rows } = await pool.query(
    `SELECT ${GROUP_COLUMNS} FROM suite_bookings WHERE group_id = $1 ORDER BY room_number ASC`,
    [groupId],
  );
  if (!rows.length) return { claimed: false };
  const head = rows[0];
  const fee = await stayConvenienceFees(pool, rows);

  // Persist an invoice PDF to Blob (best effort) → fall back to the live route.
  let invoiceUrl: string | null = head.invoice_url || null;
  if (!invoiceUrl) {
    try {
      invoiceUrl = await uploadSuiteInvoicePdf(buildInvoiceInputFromRows(rows, fee));
      await pool.query(`UPDATE suite_bookings SET invoice_url = $1 WHERE group_id = $2`, [invoiceUrl, groupId]).catch(() => {});
    } catch (e: any) {
      console.warn('[suiteGroup] invoice upload skipped:', e?.message || e);
      invoiceUrl = null;
    }
  }
  const link = invoiceUrl || `${SITE_ORIGIN}/api/suite-bookings/invoice/${encodeURIComponent(head.group_ref)}`;

  const res = await sendSms(head.customer_phone, buildGroupSmsBody(rows, link, fee));
  if (!res.success) {
    await pool.query(`UPDATE suite_bookings SET sms_sent_at = NULL WHERE group_id = $1`, [groupId]).catch(() => {});
    return { claimed: true, sent: false, error: res.error };
  }
  return { claimed: true, sent: true };
}
