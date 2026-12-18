import test from "node:test";
import assert from "node:assert/strict";
import { newBankTxEntries } from "../js/banksync.js";

test("lists only new posted recent bank transactions", () => {
  const at = Date.parse("2026-12-18T12:00:00Z");
  const before = { transactions: [{ bankId: "a", date: "2026-12-17" }] };
  const after = { accounts: [{ id: "x", name: "Checking" }], transactions: [
    { bankId: "a", date: "2026-12-17" },
    { bankId: "b", date: "2026-12-17", payee: "Novos", amount: -59.99, accountId: "x" },
    { bankId: "c", date: "2026-12-17", bankPending: true },
    { bankId: "d", date: "2026-11-01" },
  ] };
  const r = newBankTxEntries(before, after, at);
  assert.deepEqual(r.map((e) => e.id), ["tx:b"]);
  assert.equal(r[0].kind, "new");
});

test("lists bank updates with the changed fields, and confirmations when nothing differed", () => {
  const at = Date.parse("2026-12-18T12:00:00Z");
  const before = { transactions: [
    { id: "p1", bankId: "a", date: "2026-12-10", bankPending: true, payee: "Hold" },
    { id: "m1", date: "2026-12-17", amount: -5, payee: "Cafe" },
    { id: "m2", date: "2026-12-17", amount: -9, payee: "Shop" },
  ] };
  const after = { transactions: [
    { id: "p1", bankId: "a", date: "2026-12-17", bankPending: false, payee: "Hold" },
    { id: "m1", bankId: "b", date: "2026-12-17", amount: -5, payee: "Cafe" },
    { id: "m2", bankId: "c", date: "2026-12-16", amount: -9, payee: "Shop" },
  ] };
  const r = newBankTxEntries(before, after, at);
  assert.deepEqual(r.map((e) => e.kind), ["updated", "confirmed", "updated"]);
  assert.deepEqual(r[0].c, [["date", "2026-12-10", "2026-12-17"], ["bankPending", true, false]]);
  assert.deepEqual(r[2].c, [["date", "2026-12-17", "2026-12-16"]]);
});
