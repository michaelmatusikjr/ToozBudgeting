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
  assert.equal(r[0].body, "−$59.99 · Checking");
});
