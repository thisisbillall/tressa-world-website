-- Convenience fee on staff pay links: "Pay with SMS" bookings and the desk's
-- pay links (balance due, stay extension). The guest pays a small percentage
-- on top, to cover the payment gateway's charge. Reception can waive it per
-- link.
--
--   node scripts/run-migration.mjs sql/030_convenience_fee.sql
--
-- The fee is GST-inclusive: the invoice shows it as its own line, split into
-- the fee and 18% GST. It never counts towards the stay — amount_paid and the
-- balance are room money only — so a fee can't settle or overpay a bill.
--
-- Until this is applied the apps charge no fee at all (they read the setting
-- as 0), so the code can go live first.
--
-- Idempotent: safe to re-run.

-- The percentage, changed from the Prices screen. 0 turns the fee off.
ALTER TABLE suite_pricing_settings
  ADD COLUMN IF NOT EXISTS convenience_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 2.5
    CHECK (convenience_fee_percent >= 0 AND convenience_fee_percent <= 10);

-- Fee charged with a Pay-with-SMS booking's online payment, this room's share.
-- Collected once the booking is paid online (razorpay_payment_id set).
ALTER TABLE suite_bookings ADD COLUMN IF NOT EXISTS convenience_fee NUMERIC(10,2);

-- Fee charged on a desk pay link, on top of its amount. Collected once the
-- link is paid.
ALTER TABLE suite_payment_links
  ADD COLUMN IF NOT EXISTS convenience_fee NUMERIC(10,2) NOT NULL DEFAULT 0
    CHECK (convenience_fee >= 0);
