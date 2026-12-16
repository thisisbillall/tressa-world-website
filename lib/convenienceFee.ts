// Convenience fee on staff pay links ("Pay with SMS" bookings and the desk's
// pay links), sql/030. The guest pays a small percentage on top of what goes
// against the stay, to cover the payment gateway's charge.
//
// The fee is GST-inclusive: what the guest is shown is what they pay, and the
// invoice splits it into the fee and 18% GST. It never counts towards the
// stay: amount_paid and balances are room money only.
//
// Kept free of app imports so it can be tested on its own. The management app
// has a copy of the arithmetic (lib/convenienceFee.ts there); keep them equal.

export const CONVENIENCE_FEE_GST_RATE = 18;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The fee on an amount, in whole rupees. 0 when either is 0. */
export function convenienceFee(amount: number, percent: number): number {
  const a = Number(amount) || 0;
  const p = Number(percent) || 0;
  if (a <= 0 || p <= 0) return 0;
  return Math.round((a * p) / 100);
}

/** A GST-inclusive fee split for the invoice: taxable value + 18% GST. */
export function feeTax(fee: number): { fee: number; taxable: number; gst: number } {
  const f = r2(Math.max(0, Number(fee) || 0));
  const taxable = r2(f / (1 + CONVENIENCE_FEE_GST_RATE / 100));
  return { fee: f, taxable, gst: r2(f - taxable) };
}

/** Shares `total` out in proportion to `weights`, to the paisa; the rounding
 *  difference goes to the first share so they always add back to the total. */
export function splitByWeight(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + (Number(b) || 0), 0);
  if (!weights.length) return [];
  if (sum <= 0) return weights.map((_, i) => (i === 0 ? r2(total) : 0));
  const shares = weights.map((w) => r2((total * (Number(w) || 0)) / sum));
  shares[0] = r2(shares[0] + (total - shares.reduce((a, b) => a + b, 0)));
  return shares;
}

type Db = { query: (sql: string, params: any[]) => Promise<{ rows: any[] }> };

/** The fee percentage from settings. 0 (no fee) until sql/030 is applied. */
export async function convenienceFeePercent(db: Db): Promise<number> {
  try {
    const r = await db.query(
      `SELECT (to_jsonb(s) ->> 'convenience_fee_percent')::numeric AS p FROM suite_pricing_settings s WHERE id = 1`,
      [],
    );
    const p = Number(r.rows[0]?.p);
    return Number.isFinite(p) && p > 0 ? p : 0;
  } catch {
    return 0;
  }
}

/** Fees actually collected on a stay: the booking's own online payment (rows
 *  carrying convenience_fee and a Razorpay payment), plus every paid pay link.
 *  `refs` are the stay's group ref and/or booking code. */
export async function collectedConvenienceFees(
  db: Db,
  refs: string[],
  rows: Array<{ convenience_fee?: any; razorpay_payment_id?: any }>,
): Promise<number> {
  const own = rows.reduce((s, r) => s + (r.razorpay_payment_id ? Number(r.convenience_fee) || 0 : 0), 0);
  let links = 0;
  const keys = refs.filter(Boolean);
  if (keys.length) {
    try {
      const q = await db.query(
        `SELECT COALESCE(SUM((to_jsonb(l) ->> 'convenience_fee')::numeric), 0)::float AS n
           FROM suite_payment_links l
          WHERE l.group_ref = ANY($1::text[]) AND l.status = 'paid'`,
        [keys],
      );
      links = Number(q.rows[0]?.n) || 0;
    } catch {
      links = 0; // no pay links table yet
    }
  }
  return r2(own + links);
}
