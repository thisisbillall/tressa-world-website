// Unit tests for lib/suitePayLinks.ts — SMS text and money helpers, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pl = require("../../.test-build/suitePayLinks.js");

const GSM = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const oneCredit = (s) => [...s].every((c) => GSM.includes(c)) && [...s].length <= 160;
const URL_ = "https://tressaworld.com/pay/PL-ABC234";
const INVOICE = "https://tressaworld.com/api/suite-bookings/invoice/TW-ABC234";

test("P01 link codes look like PL-XXXXXX and are recognised", () => {
  for (let i = 0; i < 50; i++) assert.match(pl.makeLinkCode(), /^PL-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(pl.isLinkCode("PL-ABC234"), true);
  assert.equal(pl.isLinkCode("pl-abc234"), true);
  assert.equal(pl.isLinkCode("TW-ABC234"), false);
});

test("P02 pay-link SMS is one GSM-7 credit, even for long names and big amounts", () => {
  for (const name of ["Rahul", "Venkataraghavan Subramanian"])
    for (const purpose of ["extension", "balance"])
      for (const amount of [5250, 1234567.5]) {
        const s = pl.payLinkRequestSms({ name, purpose, room: "105", checkOut: "2027-03-17", amount, url: URL_ });
        assert.ok(oneCredit(s), `${purpose}/${name}/${amount}: ${s.length} chars\n${s}`);
        assert.ok(!s.includes("₹"));
      }
});

test("P03 receipt SMS is one GSM-7 credit and carries the invoice link", () => {
  for (const name of ["Rahul", "Venkataraghavan Subramanian"])
    for (const purpose of ["extension", "balance"]) {
      const s = pl.payLinkReceiptSms({ name, purpose, room: "105", checkOut: "2027-03-17", amount: 98765, invoiceUrl: INVOICE });
      assert.ok(oneCredit(s), `${purpose}/${name}: ${s.length} chars\n${s}`);
      assert.ok(s.includes(INVOICE));
    }
});

test("P04 extension SMS names the room and the new check-out day", () => {
  const s = pl.payLinkRequestSms({ name: "Rahul Sharma", purpose: "extension", room: "105", checkOut: "2027-03-17", amount: 5250, url: URL_ });
  assert.match(s, /Hi Rahul,/);
  assert.match(s, /Room 105 is extended till 17 Mar/);
  assert.match(s, /Pay Rs 5,250/);
  assert.match(s, /valid 1 hour/);
});

test("P05 roomDue: paid and refunded owe nothing, otherwise total − paid", () => {
  assert.equal(pl.roomDue({ total_amount: 5250, amount_paid: 0, payment_status: "paid" }), 0);
  assert.equal(pl.roomDue({ total_amount: 5250, amount_paid: 0, payment_status: "refunded" }), 0);
  assert.equal(pl.roomDue({ total_amount: 10500, amount_paid: 5250, payment_status: "pending" }), 5250);
  assert.equal(pl.roomDue({ total_amount: 4725, amount_paid: 5000, payment_status: "pending" }), 0);
});

test("P06 link lifetime is one hour", () => {
  assert.equal(pl.PAY_LINK_TTL_MINUTES, 60);
});
