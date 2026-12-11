// Unit tests for the website side of smart pricing: the stay charge the
// checkout builds from nightly prices, and pricing before migration 029.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sp = require("../../.test-build/suiteSmartPricing.js");
const rooms = require("../../.test-build/suiteRooms.js");

test("W01 flat nights give exactly the old price (base × nights)", () => {
  assert.deepEqual(rooms.computeStayCharge(5000 * 2, 5, 0), rooms.computeTypeCharge(5000, 5, 0, 2));
  assert.deepEqual(rooms.computeTypeCharge(5000, 5, 0, 1), { base: 5000, discount: 0, gstRate: 5, gst: 250, total: 5250 });
});

test("W02 a stay with a busy night: 5,000 + 6,000 + 5,500 → ₹17,325 with GST", () => {
  const rates = [5000, 6000, 5500].map((rate, i) => ({ night: `2031-09-0${i + 1}`, sold: 0, percent: 0, base: 5000, rate }));
  const charge = rooms.computeStayCharge(sp.stayBase(rates), 5, 0);
  assert.deepEqual(charge, { base: 16500, discount: 0, gstRate: 5, gst: 825, total: 17325 });
});

test("W03 an offer comes off the raised stay, then GST", () => {
  assert.deepEqual(rooms.computeStayCharge(16500, 5, 10), { base: 16500, discount: 1650, gstRate: 5, gst: 742.5, total: 15592.5 });
});

test("W04 nights of a stay across a month end; none for a same-day range", () => {
  assert.deepEqual(sp.nightsOf("2031-09-29", "2031-10-02"), ["2031-09-29", "2031-09-30", "2031-10-01"]);
  assert.deepEqual(sp.plainRates(4500, "2031-09-01", "2031-09-01"), []);
});

test("W05 before migration 029 every night prices at base", async () => {
  const db = { query: async (sql) => (/to_regprocedure/.test(sql) ? { rows: [{ ok: false }] } : assert.fail(`unexpected SQL: ${sql}`)) };
  const rates = await sp.nightlyRates("Aura - Celebration Suite", 5000, "2031-09-01", "2031-09-04", db);
  assert.deepEqual(rates.map((r) => r.rate), [5000, 5000, 5000]);
});

test("W06 what's saved on the booking row", () => {
  assert.deepEqual(sp.ratesForBooking([{ night: "2031-09-01", sold: 4, percent: 10, base: 5000, rate: 5500 }]), [
    { night: "2031-09-01", rate: 5500, percent: 10, sold: 4 },
  ]);
});
