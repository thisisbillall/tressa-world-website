// Unit tests for the convenience fee (lib/convenienceFee.ts) and the SMS that
// mention it — no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const fee = require("../../.test-build/convenienceFee.js");
const pl = require("../../.test-build/suitePayLinks.js");
const adv = require("../../.test-build/suiteAdvance.js");

const GSM = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const gsm = (s) => [...s].every((c) => GSM.includes(c));
const oneCredit = (s) => gsm(s) && [...s].length <= 160;
const URL_ = "https://tressaworld.com/pay/PL-ABC234";

test("F01 fee is the percentage of the amount, in whole rupees", () => {
  assert.equal(fee.convenienceFee(5500, 2.5), 138); // 137.5 → 138
  assert.equal(fee.convenienceFee(3500, 2.5), 88); // 87.5 → 88
  assert.equal(fee.convenienceFee(5513, 2.5), 138);
  assert.equal(fee.convenienceFee(100, 2), 2);
});

test("F02 no fee when the percentage or the amount is 0", () => {
  assert.equal(fee.convenienceFee(5500, 0), 0);
  assert.equal(fee.convenienceFee(0, 2.5), 0);
  assert.equal(fee.convenienceFee(-10, 2.5), 0);
  assert.equal(fee.convenienceFee(5500, NaN), 0);
});

test("F03 the fee is GST-inclusive: taxable + 18% GST adds back to the fee", () => {
  for (const f of [138, 88, 1, 30865, 0]) {
    const t = fee.feeTax(f);
    assert.equal(t.fee, f);
    assert.equal(Math.round((t.taxable + t.gst) * 100) / 100, f);
    if (f > 0) assert.ok(Math.abs(t.gst - t.taxable * 0.18) <= 0.01, `${f}: gst ${t.gst} vs taxable ${t.taxable}`);
  }
  assert.deepEqual(fee.feeTax(138), { fee: 138, taxable: 116.95, gst: 21.05 });
});

test("F04 splitByWeight shares to the paisa and always adds back", () => {
  for (const [total, w] of [[138, [2887.76, 2625.24]], [100, [1, 1, 1]], [1, [5775, 5250, 5250]], [0, [1, 2]]]) {
    const parts = fee.splitByWeight(total, w);
    assert.equal(parts.length, w.length);
    assert.equal(Math.round(parts.reduce((a, b) => a + b, 0) * 100) / 100, total);
  }
  assert.deepEqual(fee.splitByWeight(100, [0, 0]), [100, 0]);
  assert.deepEqual(fee.splitByWeight(5, []), []);
});

test("F05 desk pay-link SMS with a fee stays one GSM-7 credit and names the fee", () => {
  for (const name of ["Rahul", "Venkataraghavan Subramanian"])
    for (const purpose of ["extension", "balance"])
      for (const amount of [5250, 1234567.5]) {
        const f = fee.convenienceFee(amount, 2.5);
        const s = pl.payLinkRequestSms({ name, purpose, room: "105", checkOut: "2027-03-17", amount, url: URL_, fee: f });
        assert.ok(oneCredit(s), `${[...s].length} chars: ${s}`);
        assert.match(s, /conv\. fee/);
        assert.ok(s.includes(`Rs ${f.toLocaleString("en-IN")}`), s);
      }
});

test("F06 desk pay-link SMS without a fee reads exactly as before", () => {
  const s = pl.payLinkRequestSms({ name: "Rahul Rao", purpose: "balance", room: "105", checkOut: "2027-03-17", amount: 3500, url: URL_ });
  assert.equal(s, `TRESSA: Hi Rahul, balance for your stay is Rs 3,500.\nPay: ${URL_}\nLink valid 1 hour.`);
  const z = pl.payLinkRequestSms({ name: "Rahul", purpose: "balance", room: "105", checkOut: "2027-03-17", amount: 3500, url: URL_, fee: 0 });
  assert.equal(z, s);
});

test("F07 Pay-with-SMS text shows the fee next to what the link collects, GSM-7 only", () => {
  const rooms = [{ typeName: "Aura - Celebration Suite", quantity: 1 }, { typeName: "Aura - Delight Suite", quantity: 1 }];
  const a = adv.payLinkSms({ name: "Nik", rooms, nights: 1, total: 11025, payNow: 5513, advance: true, url: URL_, fee: 138 });
  assert.ok(gsm(a), a);
  assert.match(a, /Pay 50% advance Rs 5,513 \+ Rs 138 conv\. fee to confirm/);
  assert.match(a, /Balance Rs 5,512 at check-in/);
  const f = adv.payLinkSms({ name: "Nik", rooms: [rooms[0]], nights: 1, total: 5775, payNow: 5775, advance: false, url: URL_, fee: 144 });
  assert.ok(gsm(f), f);
  assert.match(f, /Pay Rs 5,775 \+ Rs 144 conv\. fee to confirm/);
  const none = adv.payLinkSms({ name: "Nik", rooms: [rooms[0]], nights: 1, total: 5775, payNow: 5775, advance: false, url: URL_ });
  assert.doesNotMatch(none, /fee/);
});

test("F08 receipt SMS for what the guest actually paid stays one credit", () => {
  const s = pl.payLinkReceiptSms({
    name: "Venkataraghavan", purpose: "extension", room: "105", checkOut: "2027-03-17",
    amount: 1234567.5 + 30864, invoiceUrl: "https://tressaworld.com/api/suite-bookings/invoice/TW-ABC234",
  });
  assert.ok(oneCredit(s), `${[...s].length}: ${s}`);
});
