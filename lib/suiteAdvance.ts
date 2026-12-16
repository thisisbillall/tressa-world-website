// Advance (part) payments for reception "pay by SMS link" suite bookings.
//
// The guest pays ADVANCE_PERCENT of the stay online and the rest at the hotel.
// Each room row carries its share in advance_amount (NULL = pay in full), and
// the confirm paths (/verify, webhook) record what was received in amount_paid.

export const ADVANCE_PERCENT = 50;

export type PaymentPlan = 'full' | 'advance';

export const isPaymentPlan = (v: unknown): v is PaymentPlan => v === 'full' || v === 'advance';

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The advance for a whole booking, split back across its rooms.
 *
 * The group figure is rounded to whole rupees so the guest sees a clean amount
 * ("Pay Rs 2,363"), then shared by each room's total; any rounding remainder
 * goes on the first room so the parts add up exactly.
 */
export function splitAdvance(roomTotals: number[]): { total: number; perRoom: number[] } {
  const sum = roomTotals.reduce((a, b) => a + b, 0);
  const total = Math.round((sum * ADVANCE_PERCENT) / 100);
  if (!roomTotals.length || sum <= 0) return { total: 0, perRoom: roomTotals.map(() => 0) };
  const perRoom = roomTotals.map((t) => round2((total * t) / sum));
  perRoom[0] = round2(perRoom[0] + (total - perRoom.reduce((a, b) => a + b, 0)));
  return { total, perRoom };
}

// ── SQL for the confirm paths ────────────────────────────────────────────────
// advance_amount is read through to_jsonb rather than named directly. The
// confirm queries run for EVERY suite payment; if sql/027 hasn't been applied
// yet, a plain column reference would make them all fail, and a paid booking
// would be swept as an abandoned hold. Through to_jsonb a missing column is
// simply NULL, which means "paid in full", exactly the old behaviour.
// Both fragments expect the suite_bookings row aliased as `b`.

const ADVANCE = `(to_jsonb(b)->>'advance_amount')::numeric`;

/** What a successful online payment covers for this row. */
export const PAID_ONLINE_SQL = `LEAST(b.total_amount, COALESCE(${ADVANCE}, b.total_amount))`;

/** 'paid' when the payment covers the row, else 'pending' (balance at the hotel). */
export const STATUS_ONLINE_SQL = `CASE WHEN ${ADVANCE} IS NOT NULL AND ${ADVANCE} < b.total_amount
                                       THEN 'pending' ELSE 'paid' END`;

/** advance_amount as a column, or NULL when the column doesn't exist yet. */
export const ADVANCE_COLUMN_SQL = `${ADVANCE} AS advance_amount`;

/**
 * The money position of a booking group, computed from its rows. A row marked
 * 'paid' counts as fully received even when amount_paid is 0: bookings made
 * before the website started writing amount_paid have exactly that shape.
 */
export function groupMoney(rows: Array<{ total_amount: any; amount_paid?: any; payment_status?: string | null }>) {
  const total = round2(rows.reduce((s, r) => s + (Number(r.total_amount) || 0), 0));
  const paid = round2(
    rows.reduce(
      (s, r) => s + (r.payment_status === 'paid' ? Number(r.total_amount) || 0 : Number(r.amount_paid) || 0),
      0,
    ),
  );
  const balance = Math.max(0, round2(total - paid));
  return { total, paid, balance, partPaid: paid > 0.005 && balance > 0.005 };
}

/** Whole rupees in GSM-7-safe form: "Rs 2,363" (no ₹, which forces a UCS-2 SMS). */
export const rs = (n: number) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

/**
 * The SMS that sends the guest their pay link (reception "Pay with SMS").
 * GSM-7 only: amounts as "Rs", no ₹ or dashes, so it stays cheap to send.
 */
/** "Aura - Celebration Suite" → "Celebration", for a short multi-type line. */
const shortType = (t: string) => t.replace(/^\s*Aura\s*-\s*/i, '').replace(/\s+Suite\s*$/i, '').trim() || t;

export function payLinkSms(p: {
  name: string;
  /** Every room type on the booking with how many of it. */
  rooms: { typeName: string; quantity: number }[];
  nights: number;
  total: number;
  payNow: number;
  advance: boolean;
  url: string;
  /** Convenience fee charged on top of payNow (0 or absent = none). */
  fee?: number;
}): string {
  const fee = Number(p.fee) > 0 ? ` + ${rs(Number(p.fee))} conv. fee` : '';
  const first = p.name.trim().split(/\s+/)[0];
  const nightsText = `${p.nights} night${p.nights > 1 ? 's' : ''}`;
  const count = p.rooms.reduce((n, r) => n + r.quantity, 0);
  // One type reads as before ("1 Aura - Celebration Suite (1 night)"); a mix
  // lists each briefly ("2 rooms - 1 Celebration + 1 Delight (1 night)").
  const stay =
    p.rooms.length === 1
      ? `${p.rooms[0].quantity} ${p.rooms[0].typeName} (${nightsText})`
      : `${count} rooms - ${p.rooms.map((r) => `${r.quantity} ${shortType(r.typeName)}`).join(' + ')} (${nightsText})`;
  return p.advance
    ? `TRESSA: Hi ${first}, ${stay} is held.\n` +
        `Pay ${ADVANCE_PERCENT}% advance ${rs(p.payNow)}${fee} to confirm: ${p.url}\n` +
        `Balance ${rs(p.total - p.payNow)} at check-in. Hold ends in 20 min.`
    : `TRESSA: Hi ${first}, ${stay} is held.\n` +
        `Pay ${rs(p.total)}${fee} to confirm: ${p.url}\n` +
        `Hold ends in 20 min.`;
}
