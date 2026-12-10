import { test } from "node:test";
import assert from "node:assert/strict";
import { freshBudgetShell, addAccount, addCategory, addTransaction, normalizeBudget, setTransactionsCleared } from "../js/mutate.js?v=1120";
import { importData, exportData } from "../js/store.js?v=1120";
import { applyBankBatch, setBankLink, findBankTx } from "../js/bankmap.js?v=1120";

function shell() {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 1000 });
  b = { ...b, categoryGroups: [{ id: "g1", name: "Everyday" }] };
  b = addCategory(b, { name: "Groceries", groupId: "g1" }).budget;
  return b;
}

test("manual entries start uncleared; an import-style add is cleared", () => {
  const b = shell();
  const chk = b.accounts[0].id;
  const cat = b.categories[0].id;
  const manual = addTransaction(b, { date: "2026-11-28", payee: "Corner Store", amount: 8, accountId: chk, categoryId: cat }).budget;
  const m = manual.transactions.find((t) => t.payee === "Corner Store");
  assert.equal(!!m.cleared, false);

  const imported = addTransaction(b, { date: "2026-11-28", payee: "CSV Shop", amount: 12, accountId: chk, categoryId: cat, categoryConfirmed: true, cleared: true }).budget;
  const i = imported.transactions.find((t) => t.payee === "CSV Shop");
  assert.equal(i.cleared, true);
});

test("Plaid-synced transactions are cleared automatically", () => {
  let b = shell();
  const chk = b.accounts[0].id;
  b = setBankLink(b, "p-chk", chk, { itemId: "item-1", institution: "Bank" });
  const r = applyBankBatch(b, {
    v: 1, itemId: "item-1", institution: "Bank", accounts: [],
    added: [{
      transaction_id: "a1", account_id: "p-chk", amount: 42.1, date: "2026-11-28",
      name: "KROGER", merchant_name: "Kroger", pending: false, pending_transaction_id: null,
      pfc: { primary: "GENERAL_MERCHANDISE", detailed: "GENERAL_MERCHANDISE_OTHER" },
    }],
    modified: [], removed: [],
  });
  const t = findBankTx(r.budget, "a1");
  assert.ok(t);
  assert.equal(t.cleared, true);
});

test("the bulk Clear action marks selected transactions cleared", () => {
  let b = shell();
  const chk = b.accounts[0].id;
  const cat = b.categories[0].id;
  b = addTransaction(b, { date: "2026-11-28", payee: "A", amount: 5, accountId: chk, categoryId: cat }).budget;
  b = addTransaction(b, { date: "2026-11-28", payee: "B", amount: 6, accountId: chk, categoryId: cat }).budget;
  const ids = b.transactions.filter((t) => t.payee === "A" || t.payee === "B").map((t) => t.id);
  assert.ok(ids.every((id) => !b.transactions.find((t) => t.id === id).cleared));
  b = setTransactionsCleared(b, ids, true);
  assert.ok(ids.every((id) => b.transactions.find((t) => t.id === id).cleared === true));
});

test("the row toggle flips cleared and back, and backup/restore keeps it", () => {
  let b = shell();
  const chk = b.accounts[0].id;
  const cat = b.categories[0].id;
  b = addTransaction(b, { date: "2026-11-28", payee: "Toggle Me", amount: 7, accountId: chk, categoryId: cat }).budget;
  const id = b.transactions.find((t) => t.payee === "Toggle Me").id;
  b = setTransactionsCleared(b, [id], true);
  assert.equal(b.transactions.find((t) => t.id === id).cleared, true);
  b = setTransactionsCleared(b, [id], false);
  assert.equal(b.transactions.find((t) => t.id === id).cleared, false);
  b = setTransactionsCleared(b, [id], true);

  const state = { sv: 1, setupComplete: true, activeBudgetId: b.id, activeUserId: "u1", users: [], budgets: [b] };
  const round = importData(exportData(state));
  const again = round.budgets.find((x) => x.id === b.id) || round.budgets[0];
  const tx = again.transactions.find((t) => t.id === id);
  assert.equal(!!tx.cleared, true);
});
