import { test } from "node:test";
import assert from "node:assert/strict";
import { storeOf } from "../js/guided/storelinks.js";
import { displayName } from "../js/payees.js";

const store = (name) => storeOf(name)?.store || null;

test("Walmart's bank names open its orders page", () => {
  for (const n of ["Walmart", "WALMART.COM", "Walmart.com 8009256278", "WAL-MART #1234", "Wal Mart", "WAL*MART", "Wal\u2011Mart Supercenter", "WM SUPERCENTER #5211", "Wm Supercenter", "WMSUPERCENTER", "WM SUPER CENTER",
    "Walmart+", "WALMART PLUS", "WMT PLUS WALMART.COM", "Walmart Neighborhood Market", "Walmart Fuel", "SQ *WALMART"]) assert.equal(store(n), "Walmart", n);
  assert.equal(storeOf("Walmart").href, "https://www.walmart.com/orders");
});

test("other businesses get no link", () => {
  for (const n of ["WM", "WM.COM", "Waste Management", "WM Superior Landfill", "Dr. Wal Martin", "Sam's Club", "SAMS CLUB #6376", "Walmart Sam\u2019s Club", "MURPHY7112ATWALMART", "Murphy USA at Walmart", "Kmart", "Stein Mart", "Target", "No payee", "", undefined]) assert.equal(store(n), null, String(n));
});

test("Amazon is recognized as before, and comes first in a name with both", () => {
  for (const n of ["Amazon", "AMZN Mktp US*2K3", "Amazon Mktpl*2k3", "Amazon Prime", "Amazon Walmart"]) assert.equal(store(n), "Amazon", n);
  assert.equal(storeOf("Amazon").href, "https://www.amazon.com/cpe/yourpayments/transactions");
});

test("a merged or renamed payee goes by the name it is shown under", () => {
  const b = { payees: [{ name: "WMT 0042 TX", canonicalName: "Walmart" }, { name: "WAL-MART #12", canonicalName: "Groceries" }] };
  assert.equal(store(displayName(b, "WMT 0042 TX")), "Walmart");
  assert.equal(store(displayName(b, "WAL-MART #12")), null);
});
