// Integration tests for the website side of smart pricing against a real
// database (needs sql/029 applied).
//
// SAFE ON PRODUCTION: every test runs inside BEGIN … ROLLBACK, so nothing is
// ever saved. Fixtures use dates in September 2031 and the suite refuses to
// run if any real booking already sits in that window.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const sp = require("../../.test-build/suiteSmartPricing.js");
const { computeStayCharge } = require("../../.test-build/suiteRooms.js");

const WINDOW = ["2031-09-01", "2031-09-30"];
const N = "2031-09-10";
const N1 = "2031-09-11";
let c;
let rooms;

async function tx(fn) {
  await c.query("BEGIN");
  try { await fn(); } finally { await c.query("ROLLBACK"); }
}
const on = (extra = {}) =>
  c.query(
    `UPDATE suite_pricing_settings
        SET enabled = true, steps = '[{"min_sold":4,"percent":10},{"min_sold":8,"percent":20}]'::jsonb,
            max_nightly = 7500, round_to = 50, excluded_types = $1::text[]
      WHERE id = 1`,
    [extra.excluded ?? []],
  );
async function fill(n) {
  for (const r of rooms.slice(0, n)) {
    const code = "ZW-" + randomBytes(4).toString("hex").toUpperCase();
    await c.query(
      `INSERT INTO suite_bookings (
         booking_code, group_id, group_ref, room_id, room_number, room_name,
         customer_name, customer_phone, check_in, check_out, nights, guests,
         base_amount, discount_amount, gst_rate, gst_amount, total_amount,
         payment_status, status, notes
       ) VALUES ($1, gen_random_uuid(), $1, $2, $3, $4, 'ZZ Test', '0000000000', $5, $6, 1, 2,
                 1000, 0, 5, 50, 1050, 'paid', 'confirmed', 'integration test fixture')`,
      [code, r.id, r.room_number, r.name, N, N1],
    );
  }
}

before(async () => {
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL is required");
  c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  assert.equal(await sp.smartPricingInstalled(c), true, "run sql/029_suite_smart_pricing.sql first");
  const clash = await c.query(
    `SELECT COUNT(*)::int n FROM suite_bookings
      WHERE status IN ('pending','confirmed','completed')
        AND daterange(check_in, check_out, '[)') && daterange($1::date, $2::date, '[)')`,
    WINDOW,
  );
  assert.equal(clash.rows[0].n, 0, "real bookings exist in the test window — refusing to run");
  rooms = (await c.query(
    `SELECT id, room_number, name FROM suite_rooms
      WHERE is_active AND NOT COALESCE(internal_only, false) ORDER BY sort_order, room_number`,
  )).rows;
  assert.ok(rooms.length >= 8, "needs at least 8 real rooms");
});
after(async () => { await c?.end(); });

test("WD01 the checkout's price for 2 Celebration rooms on a +10% night", () =>
  tx(async () => {
    await on();
    await fill(4);
    const rates = await sp.nightlyRates("Aura - Celebration Suite", 5000, N, N1, c);
    assert.deepEqual(rates.map((r) => [r.sold, r.percent, r.rate]), [[4, 10, 5500]]);
    const charge = computeStayCharge(sp.stayBase(rates), 5, 0);
    assert.equal(charge.total, 5775);
    assert.equal(Math.round(charge.total * 2 * 100) / 100, 11550); // both rooms, same price
  }));

test("WD02 switched off: base price even on a full night", () =>
  tx(async () => {
    await c.query("UPDATE suite_pricing_settings SET enabled = false WHERE id = 1");
    await fill(8);
    const [r] = await sp.nightlyRates("Aura - Celebration Suite", 5000, N, N1, c);
    assert.deepEqual([r.sold, r.percent, r.rate], [8, 0, 5000]);
  }));

test("WD03 nightly_rates is stored on the booking row as JSON", () =>
  tx(async () => {
    await on();
    await fill(8);
    const rates = await sp.nightlyRates("Aura - Delight Suite", 4500, N, N1, c);
    const code = "ZW-" + randomBytes(4).toString("hex").toUpperCase();
    const r = rooms[rooms.length - 1];
    const { rows } = await c.query(
      `INSERT INTO suite_bookings (
         booking_code, group_id, group_ref, room_id, room_number, room_name,
         customer_name, customer_phone, check_in, check_out, nights, guests,
         base_amount, discount_amount, gst_rate, gst_amount, total_amount,
         payment_status, status, notes, nightly_rates
       ) VALUES ($1, gen_random_uuid(), $1, $2, $3, $4, 'ZZ Test', '0000000000', '2031-09-20', '2031-09-21', 1, 2,
                 5400, 0, 5, 270, 5670, 'pending', 'pending', 'integration test fixture', $5)
       RETURNING nightly_rates`,
      [code, r.id, r.room_number, r.name, JSON.stringify(sp.ratesForBooking(rates))],
    );
    assert.deepEqual(rows[0].nightly_rates, [{ night: N, rate: 5400, percent: 20, sold: 8 }]);
  }));
