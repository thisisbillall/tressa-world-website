import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { guardDbConfigured, jsonError } from '@/lib/apiError';
import { isRazorpayConfigured, rzp, RZP_APP_TAG } from '@/lib/razorpay';
import { sendSms, isTwilioConfigured } from '@/lib/twilio';
import {
  PAY_LINK_TTL_MINUTES,
  isPayLinkPurpose,
  makeLinkCode,
  payLinkRequestSms,
  roomDue,
  stayRows,
} from '@/lib/suitePayLinks';
import { convenienceFee, convenienceFeePercent } from '@/lib/convenienceFee';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Staff-only (called server-to-server by the management app with the shared
// staff key). Creates a one-hour pay link for money owed on an existing stay —
// nights added at the desk, or any balance — and texts it to the guest.
//
// POST { group_ref, booking_id?, amount, purpose: 'extension' | 'balance', created_by?,
//        convenience_fee?: boolean }
// With convenience_fee the guest pays the fee (sql/030) on top of `amount`;
// only `amount` goes against the stay.
const INTERNAL_SECRET = process.env.INTERNAL_BOOKING_SECRET || '';
const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://tressaworld.com').replace(/\/$/, '');
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function POST(req: NextRequest) {
  const dbGuard = guardDbConfigured();
  if (dbGuard) return dbGuard;

  let body: any;
  try { body = await req.json(); } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const provided = req.headers.get('x-internal-secret') || '';
  if (!INTERNAL_SECRET) {
    return NextResponse.json({ success: false, error: 'Internal booking is not configured (missing INTERNAL_BOOKING_SECRET).' }, { status: 500 });
  }
  if (provided !== INTERNAL_SECRET) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const groupRef = String(body?.group_ref || '').trim().toUpperCase();
  const bookingId = body?.booking_id ? String(body.booking_id).trim() : null;
  const purpose = body?.purpose;
  const amount = r2(Number(body?.amount));
  if (!groupRef) return NextResponse.json({ success: false, error: 'group_ref is required' }, { status: 400 });
  if (!isPayLinkPurpose(purpose)) return NextResponse.json({ success: false, error: 'purpose must be extension or balance' }, { status: 400 });
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ success: false, error: 'Amount must be more than zero' }, { status: 400 });
  }
  if (!isRazorpayConfigured()) {
    return NextResponse.json({ success: false, error: 'Payment gateway not configured.' }, { status: 500 });
  }

  try {
    const rows = await stayRows(pool, groupRef);
    if (!rows.length) return NextResponse.json({ success: false, error: 'Booking not found' }, { status: 404 });
    const target = (bookingId && rows.find((r) => r.id === bookingId)) || rows[0];
    if (bookingId && target.id !== bookingId) {
      return NextResponse.json({ success: false, error: 'That room is not on this booking' }, { status: 400 });
    }

    // Never ask for more than the stay owes. An untaxed extra-bed charge lives
    // outside the room bill, so it's allowed on top.
    const extraBed = await pool.query(
      `SELECT COALESCE(SUM(extra_bed_amount), 0)::float AS n FROM suite_bookings WHERE group_ref = $1 OR booking_code = $1`,
      [groupRef],
    ).catch(() => ({ rows: [{ n: 0 }] }));
    const owed = r2(rows.reduce((s, r) => s + roomDue(r), 0) + Number(extraBed.rows[0]?.n || 0));
    if (amount > owed + 0.009) {
      return NextResponse.json(
        { success: false, error: `This stay owes Rs ${owed}; a link can't ask for more` },
        { status: 400 },
      );
    }

    const fee = body?.convenience_fee === true ? convenienceFee(amount, await convenienceFeePercent(pool)) : 0;

    const code = makeLinkCode();
    const order = await rzp().orders.create({
      amount: Math.round((amount + fee) * 100),
      currency: 'INR',
      receipt: `suitelink_${code}`,
      notes: {
        app: RZP_APP_TAG,
        link_code: code,
        group_ref: groupRef,
        purpose,
        room: target.room_number,
        convenience_fee: String(fee),
      },
    });

    // One live link per stay: an older unpaid one is retired, so the guest
    // can't be texted two different amounts for the same balance. (If an old
    // one is somehow paid anyway, the payment is still recorded.)
    await pool.query(
      `UPDATE suite_payment_links SET status = 'cancelled' WHERE group_ref = $1 AND status = 'pending'`,
      [groupRef],
    );
    // convenience_fee is only named when there is one, so a link without a
    // fee keeps working on a database that hasn't had sql/030 yet.
    const { rows: linkRows } = await pool.query(
      `INSERT INTO suite_payment_links (code, group_ref, booking_id, purpose, amount, razorpay_order_id, expires_at, created_by${fee > 0 ? ', convenience_fee' : ''})
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + ($7 || ' minutes')::interval, $8${fee > 0 ? ', $9' : ''})
       RETURNING code, expires_at`,
      [
        code, groupRef, target.id, purpose, amount, order.id, String(PAY_LINK_TTL_MINUTES),
        body?.created_by ? String(body.created_by) : null,
        ...(fee > 0 ? [fee] : []),
      ],
    );

    const url = `${SITE_ORIGIN}/pay/${code}`;
    let smsSent = false;
    if (isTwilioConfigured() && target.customer_phone) {
      const res = await sendSms(
        target.customer_phone,
        payLinkRequestSms({
          name: target.customer_name, purpose, room: target.room_number,
          checkOut: target.check_out, amount, url, fee,
        }),
      );
      smsSent = res.success;
      if (res.success) await pool.query(`UPDATE suite_payment_links SET sms_sent_at = NOW() WHERE code = $1`, [code]);
      else console.error('[internal-pay-link] sms failed:', res.error);
    }

    return NextResponse.json({
      success: true,
      data: {
        code, url, amount, convenience_fee: fee, charge: r2(amount + fee),
        expires_at: linkRows[0].expires_at, sms_sent: smsSent, phone: target.customer_phone,
      },
    });
  } catch (e) {
    return jsonError(e);
  }
}
