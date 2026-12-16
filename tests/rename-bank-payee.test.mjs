// Renaming a bank-imported transaction's payee must leave a merge record in the combined list.
import test from "node:test";
import assert from "node:assert/strict";
import { addTransaction, replaceTransaction, renameBankPayee } from "../js/mutate.js";
import { combinedList } from "../js/views/payees/resets.js";
import { displayName } from "../js/payees.js";

test("editing a bank payee saves a merge name and keeps bank fields", () => {
  let b = { id: "b1", accounts: [{ id: "a1", name: "Chk", type: "checking" }], categories: [], payees: [], transactions: [] };
  b = addTransaction(b, { id: "t1", date: "2026-12-15", payee: "Ls En Fuego Tobacco", amount: 5, accountId: "a1" }).budget;
  b.transactions[0].bankName = "Ls En Fuego Tobacco";
  const before = b.transactions[0];
  const res = replaceTransaction(b, "t1", { id: "t1", date: before.date, payee: "En Fuego", amount: 5, accountId: "a1" });
  const out = renameBankPayee(res.budget, "t1", before, "En Fuego");
  assert.equal(displayName(out, "Ls En Fuego Tobacco"), "En Fuego");
  assert.deepEqual(combinedList(out).map((x) => [x.name, x.originals]), [["En Fuego", ["Ls En Fuego Tobacco"]]]);
  assert.equal(out.transactions[0].bankName, "Ls En Fuego Tobacco");
});

test("editing a pending bank transaction keeps it pending", () => {
  let b = { id: "b1", accounts: [{ id: "a1", name: "Chk", type: "checking" }], categories: [], payees: [], transactions: [] };
  b = addTransaction(b, { id: "t1", date: "2026-12-15", payee: "Shop", amount: 5, accountId: "a1" }).budget;
  b.transactions[0] = { ...b.transactions[0], bankId: "x1", bankPending: true, bankName: "Shop" };
  const res = replaceTransaction(b, "t1", { id: "t1", date: "2026-12-15", payee: "Shop", amount: 6, accountId: "a1", note: "hi" });
  const tx = res.budget.transactions[0];
  assert.equal(tx.bankPending, true);
  assert.equal(tx.bankId, "x1");
  assert.equal(tx.amount, 6);
});
