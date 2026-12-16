// Confirmation side of pay links: record the payment and text the guest a
// receipt with a link to their up-to-date invoice. Used by /verify and the
// webhook, so one payment sends one receipt however many times it arrives.
import { pool } from './db';
import { sendSms } from './twilio';
import { applyLinkPayment, payLinkReceiptSms, stayRows } from './suitePayLinks';

const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://tressaworld.com').replace(/\/$/, '');

/** True when this Razorpay order belongs to a pay link rather than a booking. */
export async function isPayLinkOrder(orderId: string): Promise<boolean> {
  try {
    const r = await pool.query(`SELECT 1 FROM suite_payment_links WHERE razorpay_order_id = $1`, [orderId]);
    return (r.rowCount ?? 0) > 0;
  } catch {
    return false; // table not there yet (sql/028 not applied) → not a link
  }
}

/** Records the payment (one transaction) and sends the receipt SMS once. */
export async function settlePayLink(orderId: string, paymentId: string | null) {
  const client = await pool.connect();
  let result;
  try {
    await client.query('BEGIN');
    result = await applyLinkPayment(client, orderId, paymentId);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  if (result.applied && result.surplus > 0.005) {
    console.warn('[pay link] paid more than the stay owed — check for a refund', {
      code: result.link.code, surplus: result.surplus,
    });
  }

  // Receipt: claimed atomically so /verify and the webhook never both send.
  const claim = await pool.query(
    `UPDATE suite_payment_links SET receipt_sms_at = NOW()
      WHERE razorpay_order_id = $1 AND status = 'paid' AND receipt_sms_at IS NULL
      RETURNING code, group_ref, booking_id, purpose, amount,
                COALESCE((to_jsonb(suite_payment_links) ->> 'convenience_fee')::numeric, 0)::float AS convenience_fee`,
    [orderId],
  );
  const link = claim.rows[0];
  if (link) {
    try {
      const rows = await stayRows(pool, link.group_ref);
      const room = rows.find((r) => r.id === link.booking_id) || rows[0];
      if (room?.customer_phone) {
        const res = await sendSms(
          room.customer_phone,
          payLinkReceiptSms({
            name: room.customer_name,
            purpose: link.purpose,
            room: room.room_number,
            checkOut: room.check_out,
            // What the guest actually paid: the amount plus any convenience fee.
            amount: Number(link.amount) + (Number(link.convenience_fee) || 0),
            invoiceUrl: `${SITE_ORIGIN}/api/suite-bookings/invoice/${encodeURIComponent(link.group_ref)}`,
          }),
        );
        if (!res.success) {
          await pool.query(`UPDATE suite_payment_links SET receipt_sms_at = NULL WHERE code = $1`, [link.code]);
          console.error('[pay link] receipt sms failed:', res.error);
        }
      }
    } catch (e) {
      console.error('[pay link] receipt error:', e);
    }
  }
  return result;
}
