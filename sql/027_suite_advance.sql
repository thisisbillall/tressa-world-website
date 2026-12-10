-- Reception "pay by SMS link" bookings can ask the guest for a 50% advance
-- instead of the whole stay. The rest is collected at the hotel.
--   node scripts/run-migration.mjs sql/027_suite_advance.sql
--
--   advance_amount  this room's share of what the guest is asked to pay online
--                   now. NULL = pay the whole stay online (every public booking
--                   and every booking made before this column existed).
--   amount_paid     what was actually received. Owned by the management app,
--                   which added it first; repeated here (IF NOT EXISTS) so this
--                   repo's schema is complete on its own.
--
-- payment_status keeps its meaning: 'paid' only once nothing is owed, so an
-- advance booking stays 'pending' (status 'confirmed') until the desk settles
-- the balance.
--
-- Idempotent: safe to re-run.

ALTER TABLE suite_bookings ADD COLUMN IF NOT EXISTS advance_amount NUMERIC(12,2);
ALTER TABLE suite_bookings ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0;
