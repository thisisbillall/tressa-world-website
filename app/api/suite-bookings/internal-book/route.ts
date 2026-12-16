import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import {
  aggregateSuiteTypes,
  cleanupStaleSuiteBookings,
  computeStayCharge,
  getRoomsWithAvailability,
  nightsBetween,
} from '@/lib/suiteRooms';
import { nightlyRates, ratesForBooking, smartPricingInstalled, stayBase } from '@/lib/suiteSmartPricing';
import { isRazorpayConfigured, rzp, RZP_APP_TAG } from '@/lib/razorpay';
import { guardDbConfigured, jsonError } from '@/lib/apiError';
import { generateBookingCode } from '@/lib/bookingCode';
import { sendSms, isTwilioConfigured } from '@/lib/twilio';
import { isPaymentPlan, payLinkSms, splitAdvance, type PaymentPlan } from '@/lib/suiteAdvance';
import { convenienceFee, convenienceFeePercent, splitByWeight } from '@/lib/convenienceFee';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Staff-only endpoint. Reception creates a booking on the guest's behalf and we
// SMS a pay link. It reuses the SAME tagged Razorpay order as the public flow
// (notes.app='tressa-website'), so the existing webhook + refund-guard handle
// it unchanged — no new webhook, no cross-app conflict. The booking is marked
// booking_source='reception-link' so it gets a longer hold and is easy to
// distinguish.
const INTERNAL_SECRET = process.env.INTERNAL_BOOKING_SECRET || '';
const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://tressaworld.com').replace(/\/$/, '');

type Input = {
  secret?: string;
  // Several room types in one booking: [{ type_name, quantity }, …].
  rooms?: { type_name: string; quantity: number }[];
  // Older pages send a single type instead.
  type_name?: string;
  quantity?: number;
  check_in: string;
  check_out: string;
  customer_name: string;
  customer_phone: string;
  customer_email?: string;
  notes?: string;
  // 'advance' = the guest pays ADVANCE_PERCENT online now, the rest at the
  // hotel. Anything else (or absent, from an older page) = pay in full.
  payment_plan?: PaymentPlan;
  // Add the convenience fee on top of what the link collects. The staff page
  // sends it (ticked by default); an older page that doesn't means no fee.
  convenience_fee?: boolean;
};

// GET: what the staff page needs to show before booking — the convenience fee
// percentage (0 = off, or sql/030 not applied yet).
export async function GET(req: NextRequest) {
  const dbGuard = guardDbConfigured();
  if (dbGuard) return dbGuard;
  if (!INTERNAL_SECRET || req.headers.get('x-internal-secret') !== INTERNAL_SECRET) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ success: true, data: { convenience_fee_percent: await convenienceFeePercent(pool) } });
}

export async function POST(req: NextRequest) {
  const dbGuard = guardDbConfigured();
  if (dbGuard) return dbGuard;

  let body: Input;
  try { body = await req.json(); } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  // ── Staff auth: shared secret, validated server-side ──
  const provided = req.headers.get('x-internal-secret') || body.secret || '';
  if (!INTERNAL_SECRET) {
    return NextResponse.json({ success: false, error: 'Internal booking is not configured (missing INTERNAL_BOOKING_SECRET).' }, { status: 500 });
  }
  if (provided !== INTERNAL_SECRET) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  // The rooms wanted, one entry per type (a type listed twice is added up).
  const wanted = new Map<string, number>();
  const asked = Array.isArray(body.rooms) && body.rooms.length
    ? body.rooms
    : [{ type_name: body.type_name ?? '', quantity: Number(body.quantity) || 0 }];
  for (const r of asked) {
    const name = String(r?.type_name ?? '').trim();
    const q = Math.floor(Number(r?.quantity) || 0);
    if (name && q > 0) wanted.set(name, (wanted.get(name) ?? 0) + q);
  }
  const quantity = Array.from(wanted.values()).reduce((a, b) => a + b, 0);
  const plan: PaymentPlan = isPaymentPlan(body.payment_plan) ? body.payment_plan : 'full';
  if (wanted.size === 0 || quantity < 1) return NextResponse.json({ success: false, error: 'Pick at least one room' }, { status: 400 });
  if (quantity > 20) return NextResponse.json({ success: false, error: 'That is more rooms than the hotel has' }, { status: 400 });
  if (!body.customer_name?.trim()) return NextResponse.json({ success: false, error: 'Name is required' }, { status: 400 });
  const phone = (body.customer_phone || '').replace(/\D/g, '');
  if (phone.length !== 10) {
    return NextResponse.json({ success: false, error: 'Enter a valid 10-digit phone number' }, { status: 400 });
  }
  if (!body.check_in || !body.check_out || nightsBetween(body.check_in, body.check_out) < 1) {
    return NextResponse.json({ success: false, error: 'Check-out must be after check-in' }, { status: 400 });
  }
  if (!isRazorpayConfigured()) {
    return NextResponse.json({ success: false, error: 'Payment gateway not configured.' }, { status: 500 });
  }

  await cleanupStaleSuiteBookings(15);
  const nights = nightsBetween(body.check_in, body.check_out);

  try {
    const rooms = await getRoomsWithAvailability(body.check_in, body.check_out);
    const withRates = await smartPricingInstalled();

    // Each type: enough free rooms, and its price for these nights (same
    // nightly pricing as the public checkout — busy nights can cost more).
    type Pick = { room: (typeof rooms)[number]; charge: ReturnType<typeof computeStayCharge>; rates: Awaited<ReturnType<typeof nightlyRates>> };
    const assigned: Pick[] = [];
    for (const [typeName, q] of wanted) {
      const typeRooms = rooms.filter((r) => r.name === typeName);
      if (!typeRooms.length) return NextResponse.json({ success: false, error: `Unknown room type: ${typeName}` }, { status: 400 });
      // Paused rooms are not sellable even when their dates are open.
      const free = typeRooms.filter((r) => r.is_free && r.booking_enabled);
      if (free.length < q) {
        return NextResponse.json(
          { success: false, code: 'NOT_ENOUGH', error: `Only ${free.length} ${typeName} room(s) available for these dates.` },
          { status: 409 },
        );
      }
      const type = aggregateSuiteTypes(typeRooms)[0];
      const rates = await nightlyRates(type.name, type.base_price, body.check_in, body.check_out);
      const charge = computeStayCharge(stayBase(rates), type.gst_rate, type.offer_percent);
      if (charge.total <= 0) return NextResponse.json({ success: false, error: `Could not price ${typeName}` }, { status: 400 });
      for (const room of free.slice(0, q)) assigned.push({ room, charge, rates });
    }

    const grandTotal = Math.round(assigned.reduce((s, a) => s + a.charge.total, 0) * 100) / 100;
    const typeSummary = Array.from(wanted, ([typeName, q]) => ({ typeName, quantity: q }));
    // What the guest pays through the link: the whole stay, or the advance.
    const advance = plan === 'advance' ? splitAdvance(assigned.map((a) => a.charge.total)) : null;
    const payNow = advance ? advance.total : grandTotal;
    if (payNow <= 0) return NextResponse.json({ success: false, error: 'Could not price this booking' }, { status: 400 });
    // Convenience fee on top of what the link collects, shared over the rooms
    // like the payment itself. It never counts towards the stay.
    const fee = body.convenience_fee === true ? convenienceFee(payNow, await convenienceFeePercent(pool)) : 0;
    const feePerRoom = fee > 0
      ? splitByWeight(fee, advance ? advance.perRoom : assigned.map((a) => a.charge.total))
      : null;

    // reserve atomically (booking_source='reception-link')
    const client = await pool.connect();
    let groupId = '';
    let groupRef = '';
    const created: any[] = [];
    try {
      await client.query('BEGIN');
      groupId = (await client.query('SELECT gen_random_uuid() AS id')).rows[0].id;
      groupRef = generateBookingCode();
      for (const [i, { room, charge, rates }] of assigned.entries()) {
        const values = [
          generateBookingCode(), groupId, groupRef,
          room.id, room.room_number, room.name,
          body.customer_name.trim(), phone, (body.customer_email ?? '').trim() || null,
          body.check_in, body.check_out, nights, room.max_guests,
          charge.base, charge.discount, charge.gstRate, charge.gst, charge.total, body.notes?.trim() || null,
        ];
        // Optional columns are only named when used, so a booking without
        // them keeps working on a database that hasn't had that migration
        // (advance: sql/027, nightly rates: sql/029, convenience fee: sql/030).
        const extra: [string, unknown][] = [];
        if (advance) extra.push(['advance_amount', advance.perRoom[i]]);
        if (withRates) extra.push(['nightly_rates', JSON.stringify(ratesForBooking(rates))]);
        if (feePerRoom) extra.push(['convenience_fee', feePerRoom[i]]);
        const { rows } = await client.query(
          `INSERT INTO suite_bookings (
             booking_code, group_id, group_ref,
             room_id, room_number, room_name,
             customer_name, customer_phone, customer_email,
             check_in, check_out, nights, guests,
             base_amount, discount_amount, gst_rate, gst_amount, total_amount,
             payment_status, status, notes, booking_source${extra.map(([c]) => `, ${c}`).join('')}
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'pending','pending',$19,'reception-link'${extra.map((_, k) => `,$${20 + k}`).join('')})
           RETURNING *`,
          [...values, ...extra.map(([, v]) => v)],
        );
        created.push(rows[0]);
      }
      await client.query('COMMIT');
    } catch (e: any) {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
      if (e?.code === '23P01') {
        return NextResponse.json(
          { success: false, code: 'ALREADY_BOOKED', error: 'Those rooms were just taken. Please try again.' },
          { status: 409 },
        );
      }
      if (e?.code === '42703' && advance) {
        return NextResponse.json(
          { success: false, error: 'Advance payments need a database update first (sql/027_suite_advance.sql). Use full payment for now.' },
          { status: 500 },
        );
      }
      if (e?.code === '42703' && feePerRoom) {
        return NextResponse.json(
          { success: false, error: 'The convenience fee needs a database update first (sql/030_convenience_fee.sql). Untick it for now.' },
          { status: 500 },
        );
      }
      throw e;
    }
    client.release();

    // one tagged Razorpay order (same shape as the public flow), for whatever
    // the guest pays now: the whole stay, or just the advance
    let order;
    try {
      order = await rzp().orders.create({
        amount: Math.round((payNow + fee) * 100),
        currency: 'INR',
        receipt: `suitegrp_${groupId.slice(0, 12)}`,
        notes: {
          app: RZP_APP_TAG,
          group_id: groupId, group_ref: groupRef,
          type: typeSummary.map((t) => `${t.quantity}x ${t.typeName}`).join(', ').slice(0, 250),
          rooms: created.map((b) => b.room_number).join(','), nights: String(nights),
          customer_name: body.customer_name, customer_phone: phone,
          source: 'reception-link',
          plan,
          stay_total: String(grandTotal),
          convenience_fee: String(fee),
        },
      });
    } catch (rzpErr: any) {
      await pool.query(`UPDATE suite_bookings SET status='cancelled', payment_status='failed' WHERE group_id=$1`, [groupId]).catch(() => {});
      console.error('[internal-book] razorpay error:', rzpErr?.error || rzpErr);
      throw rzpErr;
    }
    await pool.query(`UPDATE suite_bookings SET razorpay_order_id=$1 WHERE group_id=$2`, [order.id, groupId]);

    // SMS the guest a link to the pay page. Amounts use "Rs", never ₹: one
    // non-GSM character turns the whole text into UCS-2 and multiplies the
    // number of SMS credits it costs.
    const payUrl = `${SITE_ORIGIN}/pay/${encodeURIComponent(groupRef)}`;
    let smsSent = false;
    if (isTwilioConfigured()) {
      const msg = payLinkSms({
        name: body.customer_name,
        rooms: typeSummary,
        nights,
        total: grandTotal,
        payNow,
        advance: !!advance,
        url: payUrl,
        fee,
      });
      const res = await sendSms(phone, msg);
      smsSent = res.success;
      if (!res.success) console.error('[internal-book] sms failed:', res.error);
    }

    return NextResponse.json({
      success: true,
      group: {
        group_id: groupId, group_ref: groupRef, nights, quantity,
        type_name: typeSummary.map((t) => t.typeName).join(', '),
        rooms: typeSummary,
      },
      total_amount: grandTotal,
      payment_plan: plan,
      pay_now: payNow,
      convenience_fee: fee,
      charge_now: Math.round((payNow + fee) * 100) / 100,
      balance: Math.round((grandTotal - payNow) * 100) / 100,
      pay_url: payUrl,
      sms_sent: smsSent,
    });
  } catch (e) {
    return jsonError(e);
  }
}
