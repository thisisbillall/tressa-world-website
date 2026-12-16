import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { RZP_KEY_ID } from '@/lib/razorpay';
import { guardDbConfigured, jsonError } from '@/lib/apiError';
import { ADVANCE_COLUMN_SQL, groupMoney } from '@/lib/suiteAdvance';
import { isLinkCode, stayRows } from '@/lib/suitePayLinks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/suite-bookings/pay-info?ref=TW-XXXXXX
// Public: the pay page uses this to render the amount and re-open checkout for
// an existing (staff-created) order. Returns the group's payment status, and
// for an advance booking what is due now online vs. later at the hotel.
export async function GET(req: NextRequest) {
  const dbGuard = guardDbConfigured();
  if (dbGuard) return dbGuard;

  const ref = (new URL(req.url).searchParams.get('ref') || '').trim().toUpperCase();
  if (!ref) return NextResponse.json({ success: false, error: 'ref required' }, { status: 400 });

  try {
    // A pay link (PL-XXXXXX) for money owed on an existing stay.
    if (isLinkCode(ref)) {
      const { rows: links } = await pool.query(
        `SELECT l.code, l.group_ref, l.booking_id, l.purpose, l.amount, l.status, l.razorpay_order_id,
                l.expires_at, (l.expires_at < NOW()) AS expired,
                COALESCE((to_jsonb(l) ->> 'convenience_fee')::numeric, 0)::float AS convenience_fee
           FROM suite_payment_links l WHERE l.code = $1`,
        [ref],
      );
      const link = links[0];
      if (!link) return NextResponse.json({ success: false, error: 'Payment link not found' }, { status: 404 });
      const rows = await stayRows(pool, link.group_ref);
      const room = rows.find((r) => r.id === link.booking_id) || rows[0];
      const state = link.status === 'paid' ? 'paid' : link.status === 'cancelled' ? 'replaced' : link.expired ? 'expired' : 'open';
      // What goes against the stay, the fee on top, and what the guest pays.
      const linkFee = Number(link.convenience_fee) || 0;
      const linkCharge = Math.round((Number(link.amount) + linkFee) * 100) / 100;
      return NextResponse.json({
        success: true,
        data: {
          kind: 'link',
          code: link.code,
          group_ref: link.group_ref,
          purpose: link.purpose,
          state,
          amount: Number(link.amount),
          convenience_fee: linkFee,
          charge: linkCharge,
          expires_at: link.expires_at,
          customer_name: room?.customer_name ?? '',
          room_number: room?.room_number ?? '',
          room_name: room?.room_name ?? '',
          check_in: room?.check_in ?? null,
          check_out: room?.check_out ?? null,
          razorpay:
            state === 'open'
              ? { order_id: link.razorpay_order_id, amount: Math.round(linkCharge * 100), currency: 'INR', key_id: RZP_KEY_ID }
              : null,
        },
      });
    }

    const { rows } = await pool.query(
      `SELECT b.group_ref, b.group_id, b.room_name, b.room_number, b.customer_name,
              b.customer_phone, b.check_in, b.check_out, b.nights, b.guests,
              b.total_amount, b.amount_paid, b.payment_status, b.status,
              b.razorpay_order_id, b.razorpay_payment_id, ${ADVANCE_COLUMN_SQL},
              (to_jsonb(b) ->> 'convenience_fee')::numeric AS convenience_fee
         FROM suite_bookings b
        WHERE b.group_ref = $1
        ORDER BY b.room_number ASC`,
      [ref],
    );
    if (!rows.length) return NextResponse.json({ success: false, error: 'Booking not found' }, { status: 404 });

    const first = rows[0];
    const money = groupMoney(rows);
    const total = money.total;
    const isAdvance = rows.some((r) => r.advance_amount != null);
    const advanceTotal = isAdvance
      ? Math.round(rows.reduce((s, r) => s + (Number(r.advance_amount ?? r.total_amount) || 0), 0) * 100) / 100
      : total;
    // Convenience fee charged on top of the link's payment (sql/030).
    const fee = Math.round(rows.reduce((s, r) => s + (Number(r.convenience_fee) || 0), 0) * 100) / 100;
    const paid = rows.every((r) => r.payment_status === 'paid');
    // The link's job is done once its Razorpay order has been paid: in full,
    // or the advance (the order itself can't be paid twice). Any balance is
    // collected at the hotel, not through this link.
    const settledOnline = paid || rows.some((r) => !!r.razorpay_payment_id && r.status === 'confirmed');

    // A booking can mix room types (reception pay links): "1 × Celebration
    // Suite + 1 × Delight Suite". One type reads as before: "2 × Delight Suite".
    const byType = new Map<string, number>();
    for (const r of rows) byType.set(r.room_name, (byType.get(r.room_name) ?? 0) + 1);
    const roomsLabel = Array.from(byType, ([n, q]) => `${q} × ${n}`).join(' + ');

    return NextResponse.json({
      success: true,
      data: {
        group_ref: first.group_ref,
        customer_name: first.customer_name,
        room_name: first.room_name,
        rooms_label: roomsLabel,
        room_numbers: rows.map((r) => r.room_number),
        check_in: first.check_in,
        check_out: first.check_out,
        nights: first.nights,
        quantity: rows.length,
        total_amount: total,
        payment_plan: isAdvance ? 'advance' : 'full',
        // What the guest pays through this link, and what is left after it.
        pay_now: advanceTotal,
        convenience_fee: fee,
        charge_now: Math.round((advanceTotal + fee) * 100) / 100,
        balance_after: Math.max(0, Math.round((total - advanceTotal) * 100) / 100),
        // What has actually been received so far, and what is still owed.
        amount_paid: money.paid,
        balance_due: money.balance,
        settled_online: settledOnline,
        payment_status: paid ? 'paid' : first.payment_status,
        status: first.status,
        razorpay: settledOnline
          ? null
          : {
              order_id: first.razorpay_order_id,
              amount: Math.round((advanceTotal + fee) * 100),
              currency: 'INR',
              key_id: RZP_KEY_ID,
            },
      },
    });
  } catch (e) {
    return jsonError(e);
  }
}
