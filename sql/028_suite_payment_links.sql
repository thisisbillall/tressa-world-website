-- Pay links for money owed on a suite stay that already exists: the nights a
-- guest added at the desk (stay extension) or any balance still due. Reception
-- creates one from the management app; the guest gets an SMS, pays on
-- /pay/PL-XXXXXX, and the amount is added to amount_paid on their booking.
--
--   node scripts/run-migration.mjs sql/028_suite_payment_links.sql
--
-- A link only takes money; it never holds a room (the stay is already
-- extended when the link is sent). It is valid for an hour — after that the
-- pay page refuses to start a payment, but a payment Razorpay already captured
-- is still recorded rather than lost.
--
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS suite_payment_links (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                TEXT UNIQUE NOT NULL,            -- PL-XXXXXX, in the SMS
  group_ref           TEXT NOT NULL,                   -- the stay it pays towards
  booking_id          UUID,                            -- the room it is for, when it is one room's (e.g. an extension)
  purpose             TEXT NOT NULL CHECK (purpose IN ('extension', 'balance')),
  amount              NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'paid', 'cancelled')),
  razorpay_order_id   TEXT UNIQUE,
  razorpay_payment_id TEXT,
  expires_at          TIMESTAMPTZ NOT NULL,
  created_by          TEXT,
  sms_sent_at         TIMESTAMPTZ,
  receipt_sms_at      TIMESTAMPTZ,                     -- claim for the "payment received" SMS
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at             TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_suite_payment_links_group ON suite_payment_links (group_ref);
