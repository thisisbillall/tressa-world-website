// Integration tests for applyLinkPayment against a real database.
// SAFE ON PRODUCTION: everything runs inside BEGIN … ROLLBACK (the pay-link
// table is even created inside the transaction when it doesn't exist yet).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const { applyLinkPayment, makeLinkCode } = require("../../.test-build/suitePayLinks.js");
const MIGRATION = readFileSync(new URL("../../sql/028_suite_payment_links.sql", import.meta.url), "utf8");

let c, room;
const tag = () => randomBytes(4).toString("hex").toUpperCase();

async function tx(fn) {
  await c.query("BEGIN");
  try {
    await c.query(MIGRATION);
    await fn();
  } finally {
    await c.query("ROLLBACK");
  }
}
async function booking(group, { total = 5250, paid = 0, status = "pending", extraBed = 0, roomNo } = {}) {
  const r = roomNo ? (await c.query(`SELECT * FROM suite_rooms WHERE room_number = $1`, [roomNo])).rows[0] : room;
  const { rows } = await c.query(
    `INSERT INTO suite_bookings (booking_code, group_id, group_ref, room_id, room_number, room_name, customer_name,
        customer_phone, check_in, check_out, nights, guests, base_amount, discount_amount, gst_rate, gst_amount,
        total_amount, payment_status, status, booking_source, notes, amount_paid, extra_bed_amount)
     VALUES ($1, gen_random_uuid(), $2, $3, $4, $5, 'ZZ Test', '0000000000', '2031-06-10', '2031-06-11', 1, 2,
             $6, 0, 5, $7, $8, $9, 'confirmed', 'walk-in', 'integration test fixture', $10, $11)
     RETURNING id`,
    ["ZT-" + tag(), group, r.id, r.room_number, r.name, +(total / 1.05).toFixed(2), +(total - total / 1.05).toFixed(2), total, status, paid, extraBed],
  );
  return rows[0].id;
}
async function link(group, bookingId, amount, status = "pending") {
  const order = "order_TEST" + tag();
  await c.query(
    `INSERT INTO suite_payment_links (code, group_ref, booking_id, purpose, amount, status, razorpay_order_id, expires_at)
     VALUES ($1, $2, $3, 'balance', $4, $5, $6, NOW() + interval '1 hour')`,
    [makeLinkCode(), group, bookingId, amount, status, order],
  );
  return order;
}
const row = async (id) =>
  (await c.query(`SELECT amount_paid::float paid, total_amount::float total, payment_status, notes FROM suite_bookings WHERE id = $1`, [id])).rows[0];

before(async () => {
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL is required");
  c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const clash = await c.query(
    `SELECT COUNT(*)::int n FROM suite_bookings WHERE status IN ('pending','confirmed')
       AND daterange(check_in, check_out, '[)') && daterange('2031-06-01', '2031-07-31', '[)')`,
  );
  assert.equal(clash.rows[0].n, 0, "real bookings exist in the test window — refusing to run");
  room = (await c.query(`SELECT * FROM suite_rooms WHERE room_number = '105'`)).rows[0];
  assert.ok(room, "room 105 needed");
});
after(async () => { await c?.end(); });

test("L01 extension link pays its room in full → room becomes paid, link paid", () =>
  tx(async () => {
    const g = "ZT-G" + tag();
    const b = await booking(g, { total: 10500, paid: 5250 });
    const order = await link(g, b, 5250);
    const r = await applyLinkPayment(c, order, "pay_TEST1");
    assert.equal(r.applied, true);
    assert.equal(r.credited, 5250);
    assert.equal(r.surplus, 0);
    const after = await row(b);
    assert.equal(after.paid, 10500);
    assert.equal(after.payment_status, "paid");
    assert.match(after.notes, /5250 paid online via PL-.* \(pay_TEST1\)/);
    const l = (await c.query(`SELECT status, razorpay_payment_id FROM suite_payment_links WHERE razorpay_order_id = $1`, [order])).rows[0];
    assert.deepEqual(l, { status: "paid", razorpay_payment_id: "pay_TEST1" });
  }));

test("L02 balance link spreads across the rooms that owe, link's own room first", () =>
  tx(async () => {
    const g = "ZT-G" + tag();
    const a = await booking(g, { total: 5250, paid: 0 });
    const b = await booking(g, { total: 5250, paid: 2000, roomNo: "205" });
    const order = await link(g, b, 8500);
    const r = await applyLinkPayment(c, order, "pay_TEST2");
    assert.equal(r.rooms[0].id, b); // own room first
    assert.equal((await row(a)).payment_status, "paid");
    assert.equal((await row(b)).payment_status, "paid");
    assert.equal(r.surplus, 0);
  }));

test("L03 the same payment arriving twice (verify + webhook) is credited once", () =>
  tx(async () => {
    const g = "ZT-G" + tag();
    const b = await booking(g, { total: 5250 });
    const order = await link(g, b, 5250);
    assert.equal((await applyLinkPayment(c, order, "pay_TEST3")).applied, true);
    const again = await applyLinkPayment(c, order, "pay_TEST3");
    assert.deepEqual(again, { applied: false, reason: "already_paid" });
    assert.equal((await row(b)).paid, 5250);
  }));

test("L04 an order that isn't a pay link is left alone", () =>
  tx(async () => {
    assert.deepEqual(await applyLinkPayment(c, "order_NOT_A_LINK", "pay_X"), { applied: false, reason: "not_a_link" });
  }));

test("L05 older website booking marked paid (amount_paid 0) is never credited again", () =>
  tx(async () => {
    const g = "ZT-G" + tag();
    const legacy = await booking(g, { total: 5250, paid: 0, status: "paid" });
    const owing = await booking(g, { total: 5250, paid: 0, roomNo: "205" });
    const order = await link(g, legacy, 5250);
    const r = await applyLinkPayment(c, order, "pay_TEST5");
    assert.equal(r.rooms.length, 1);
    assert.equal(r.rooms[0].id, owing);
    assert.equal((await row(legacy)).paid, 0);
    assert.equal((await row(owing)).payment_status, "paid");
  }));

test("L06 a link that included the extra bed credits the rooms; the bed part is the surplus", () =>
  tx(async () => {
    const g = "ZT-G" + tag();
    const b = await booking(g, { total: 5250, paid: 0, extraBed: 800 });
    const order = await link(g, b, 6050);
    const r = await applyLinkPayment(c, order, "pay_TEST6");
    assert.equal(r.credited, 5250);
    assert.equal(r.surplus, 800);
    assert.equal((await row(b)).payment_status, "paid");
  }));

test("L07 a replaced (cancelled) link that still gets paid is recorded, not lost", () =>
  tx(async () => {
    const g = "ZT-G" + tag();
    const b = await booking(g, { total: 5250 });
    const order = await link(g, b, 5250, "cancelled");
    assert.equal((await applyLinkPayment(c, order, "pay_TEST7")).applied, true);
    assert.equal((await row(b)).paid, 5250);
  }));

test("L08 partial link leaves the rest due and the room pending", () =>
  tx(async () => {
    const g = "ZT-G" + tag();
    const b = await booking(g, { total: 10500, paid: 0 });
    const order = await link(g, b, 5250);
    await applyLinkPayment(c, order, "pay_TEST8");
    const after = await row(b);
    assert.equal(after.paid, 5250);
    assert.equal(after.payment_status, "pending");
  }));

test("L09 nothing from these tests is left behind", async () => {
  const r = await c.query(`SELECT COUNT(*)::int n FROM suite_bookings WHERE notes = 'integration test fixture'`);
  assert.equal(r.rows[0].n, 0);
});
