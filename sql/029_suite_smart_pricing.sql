-- Smart pricing for suites: the nightly price goes up as the hotel fills.
--
--   node scripts/run-migration.mjs sql/029_suite_smart_pricing.sql
--
-- For each night, count the rooms already sold across the hotel and raise the
-- room's base price by the highest step reached (e.g. 4+ sold: +10%, 8+ sold:
-- +20%). The base price in suite_rooms is never changed: the raise is worked
-- out at quote time by suite_nightly_rates(), which the website and the
-- management app both call, so the two can never disagree on a price. Offer
-- and GST are applied on top by the apps, exactly as before.
--
-- Starts OFF: with enabled = false every night prices at base, so applying this
-- changes nothing until someone turns it on from the Prices screen.
--
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS suite_pricing_settings (
  id              INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),     -- one row only
  enabled         BOOLEAN NOT NULL DEFAULT FALSE,
  -- [{"min_sold": 4, "percent": 10}, {"min_sold": 8, "percent": 20}]
  steps           JSONB NOT NULL
                    DEFAULT '[{"min_sold":4,"percent":10},{"min_sold":8,"percent":20}]'::jsonb
                    CHECK (jsonb_typeof(steps) = 'array'),
  -- A raise never takes a night above this (pre-GST). ₹7,500 is where room
  -- GST moves from 5% to 18%, and GST here is set by hand per room type.
  max_nightly     NUMERIC(12,2) DEFAULT 7500 CHECK (max_nightly IS NULL OR max_nightly > 0),
  round_to        INT NOT NULL DEFAULT 50 CHECK (round_to BETWEEN 0 AND 1000),
  excluded_types  TEXT[] NOT NULL DEFAULT '{}',                 -- room types never raised
  updated_by      TEXT,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO suite_pricing_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- What each night of a booking was actually sold at, e.g.
-- [{"night":"2026-12-12","rate":5500,"percent":10,"sold":5}]. Kept for reports
-- and questions later; the amounts on the row stay the source of truth.
ALTER TABLE suite_bookings ADD COLUMN IF NOT EXISTS nightly_rates JSONB;

-- Rooms occupied on one night, across the hotel. Matches how the management
-- app decides a room is taken: held, confirmed or completed stays, cut short
-- at the day the guest actually checked out. The internal switch room (900)
-- and cancelled stays don't count, and a blocked room isn't "sold".
CREATE OR REPLACE FUNCTION suite_rooms_sold(p_night DATE)
RETURNS INT
LANGUAGE sql STABLE AS $$
  SELECT COUNT(DISTINCT b.room_id)::int
    FROM suite_bookings b
    JOIN suite_rooms r ON r.id = b.room_id
   WHERE b.status IN ('pending', 'confirmed', 'completed')
     AND NOT COALESCE(r.internal_only, FALSE)
     AND b.check_in <= p_night
     AND GREATEST(
           b.check_in,
           COALESCE((b.checked_out_at AT TIME ZONE 'Asia/Kolkata')::date, b.check_out)
         ) > p_night
$$;

-- The price of each night of a stay for one room type, from its base price.
-- One row per night in [check_in, check_out).
CREATE OR REPLACE FUNCTION suite_nightly_rates(
  p_type TEXT, p_base NUMERIC, p_check_in DATE, p_check_out DATE
)
RETURNS TABLE (night DATE, sold INT, percent NUMERIC, base NUMERIC, rate NUMERIC)
LANGUAGE sql STABLE AS $$
  WITH s AS (
    SELECT enabled, steps, max_nightly, round_to, excluded_types
      FROM suite_pricing_settings
     WHERE id = 1
  ),
  n AS (
    SELECT d::date AS night
      FROM generate_series(p_check_in::timestamp, (p_check_out - 1)::timestamp, interval '1 day') d
  ),
  p AS (
    SELECT n.night,
           suite_rooms_sold(n.night) AS sold,
           COALESCE(p_base, 0)::numeric AS base,
           s.max_nightly,
           s.round_to,
           s.enabled,
           s.steps,
           s.excluded_types
      FROM n
      LEFT JOIN s ON TRUE
  ),
  q AS (
    SELECT p.*,
           CASE
             WHEN p.enabled IS TRUE
              AND NOT (p_type = ANY (COALESCE(p.excluded_types, '{}')))
             THEN COALESCE((
                    SELECT MAX((e->>'percent')::numeric)
                      FROM jsonb_array_elements(p.steps) e
                     WHERE (e->>'min_sold')::int <= p.sold
                  ), 0)
             ELSE 0
           END AS pct
      FROM p
  )
  SELECT q.night,
         q.sold,
         q.pct AS percent,
         q.base,
         CASE
           WHEN q.pct <= 0 THEN q.base
           -- Raised, rounded, held under the cap; never below base (a base
           -- already over the cap is simply left alone).
           ELSE GREATEST(
                  q.base,
                  LEAST(
                    q.max_nightly,
                    CASE
                      WHEN COALESCE(q.round_to, 0) > 0
                        THEN ROUND(q.base * (1 + q.pct / 100) / q.round_to) * q.round_to
                      ELSE ROUND(q.base * (1 + q.pct / 100), 2)
                    END
                  )
                )
         END AS rate
    FROM q
   ORDER BY q.night
$$;
