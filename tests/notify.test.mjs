import { test } from "node:test";
import assert from "node:assert/strict";
import { alertSummary, collectReminders } from "../js/notify.js";

const month = "2026-11";
const budget = {
  accounts: [{ id: "chk", name: "Checking", lastReconciled: "2020-01-01" }],
  creditCards: [],
  categories: [{ id: "rent", name: "Rent", dueDay: 1, leadDays: 3, reminderTime: "08:00" }],
  transactions: [],
  reminders: [{ id: "custom-1", kind: "custom", title: "Custom ping", body: "hi", date: "2026-11-27" }],
  monthlyBudgets: {},
  inflows: {},
};

test("collectReminders never returns rta, bill, or custom reminders", () => {
  const rules = collectReminders(budget, month);
  assert.ok(!rules.some((r) => r.kind === "rta"));
  assert.ok(!rules.some((r) => r.kind === "bill"));
  assert.ok(!rules.some((r) => r.kind === "custom"));
  assert.ok(!rules.some((r) => r.id === "custom-1"));
  assert.ok(!rules.some((r) => String(r.id || "").startsWith("bill:")));
  assert.ok(!rules.some((r) => String(r.id || "").startsWith("rta:")));
});

function baseBudget() {
  return {
    accounts: [{ id: "chk", name: "Checking" }],
    creditCards: [],
    categories: [],
    payees: [],
    transactions: [],
    rejectedMerges: [],
    mergeExcludeWords: ["TST*"],
    pendingDuplicates: [],
    monthlyBudgets: {},
    inflows: {},
  };
}

test("collectReminders includes possible payee merges and marks them panel-only", () => {
  const budget = baseBudget();
  budget.payees = [
    { id: "p1", name: "Starbucks", canonicalName: "Starbucks" },
    { id: "p2", name: "Starbucks #12", canonicalName: "Starbucks #12" },
  ];
  budget.transactions = [
    { id: "t1", type: "expense", amount: 5, accountId: "chk", originalPayee: "Starbucks", payee: "Starbucks" },
    { id: "t2", type: "expense", amount: 6, accountId: "chk", originalPayee: "Starbucks #12", payee: "Starbucks #12" },
  ];
  const rules = collectReminders(budget, month);
  const merge = rules.find((r) => r.kind === "merge");
  assert.ok(merge, "expected a merge suggestion alert");
  assert.equal(merge.id, "merge-suggestions");
  assert.equal(merge.panelOnly, true);
  assert.match(merge.title, /1 payee looks like a duplicate$/);
  assert.equal(merge.action.label, "Review payees");
  assert.ok(!rules.some((r) => r.kind === "fuzzy"));
});

test("collectReminders includes pending fuzzy duplicates and marks them panel-only", () => {
  const budget = baseBudget();
  budget.transactions = [
    { id: "e1", type: "expense", amount: 12, accountId: "chk", date: "2026-11-02", originalPayee: "Store", payee: "Store" },
    { id: "n1", type: "expense", amount: 12, accountId: "chk", date: "2026-11-03", originalPayee: "Store", payee: "Store" },
  ];
  budget.pendingDuplicates = [
    { newTxId: "n1", existingTxId: "e1" },
    { newTxId: "missing", existingTxId: "e1" },
  ];
  const rules = collectReminders(budget, month);
  const fuzzy = rules.find((r) => r.kind === "fuzzy");
  assert.ok(fuzzy, "expected a fuzzy duplicate alert");
  assert.equal(fuzzy.id, "fuzzy-duplicates");
  assert.equal(fuzzy.panelOnly, true);
  assert.equal(fuzzy.title, "Potential duplicate transaction found");
  assert.match(fuzzy.body, /^1 transaction may be duplicated/);
  assert.equal(fuzzy.action.label, "Review duplicates");
  const dropped = { ...budget, transactions: budget.transactions.filter((t) => t.id !== "n1") };
  assert.ok(!collectReminders(dropped, month).some((r) => r.kind === "fuzzy"));
});

import { needsApproval } from "../js/notify.js";
import { confirmCategories, setTxCategory } from "../js/mutate.js";

test("needsApproval is true for suggested, uncategorized, and no-account expenses", () => {
  assert.equal(needsApproval({ type: "expense", accountId: "chk", categoryId: "rent", categoryConfirmed: false }), true);
  assert.equal(needsApproval({ type: "expense", accountId: "chk" }), true);
  assert.equal(needsApproval({ type: "expense", accountId: "chk", categoryId: "", splits: null }), true);
  assert.equal(needsApproval({ type: "income", payee: "Job" }), true, "no account counts");
  assert.equal(needsApproval({ type: "expense", categoryId: "rent", categoryConfirmed: true }), true, "no account counts even if confirmed");
});

test("needsApproval is false for confirmed, split, income, transfer, and payment transactions that have an account", () => {
  assert.equal(needsApproval({ type: "expense", accountId: "chk", categoryId: "rent", categoryConfirmed: true }), false);
  assert.equal(needsApproval({ type: "expense", accountId: "chk", categoryId: "rent", splits: [{ categoryId: "rent", amount: 5 }] }), false);
  assert.equal(needsApproval({ type: "income", accountId: "chk", categoryId: null }), false);
  assert.equal(needsApproval({ type: "transfer", accountId: "chk", transferAccountId: "sav" }), false);
  assert.equal(needsApproval({ type: "payment", accountId: "chk", categoryId: "pay" }), false);
  assert.equal(needsApproval(null), false);
});

function attentionBudget() {
  return {
    accounts: [{ id: "chk", name: "Checking" }],
    creditCards: [],
    categories: [{ id: "groc", name: "Groceries" }, { id: "gas", name: "Gas" }],
    payees: [],
    transactions: [
      { id: "t-old", type: "expense", accountId: "chk", payee: "Old Store", amount: 10, date: "2026-11-01", categoryId: "groc", categoryConfirmed: false },
      { id: "t-miss", type: "expense", accountId: "chk", payee: "Mystery Shop", amount: 22.5, date: "2026-11-26", categoryConfirmed: true },
      { id: "t-sug", type: "expense", accountId: "chk", payee: "Shell", amount: 40, date: "2026-11-20", categoryId: "gas", categoryConfirmed: false },
      { id: "t-ok", type: "expense", accountId: "chk", payee: "Rent", amount: 100, date: "2026-11-02", categoryId: "groc", categoryConfirmed: true },
      { id: "t-inc", type: "income", accountId: "chk", payee: "Payroll", amount: 500, date: "2026-11-27" },
      { id: "t-split", type: "expense", accountId: "chk", payee: "Split Co", amount: 30, date: "2026-11-25", splits: [{ categoryId: "groc", amount: 30 }], categoryConfirmed: false },
    ],
    rejectedMerges: [],
    mergeExcludeWords: ["TST*"],
    pendingDuplicates: [],
    monthlyBudgets: {},
    inflows: {},
  };
}

test("the unconfirmed-transactions alert matches JSX count, copy, and item order", () => {
  const rules = collectReminders(attentionBudget(), month);
  const alert = rules.find((r) => r.id === "unconfirmed-transactions");
  assert.ok(alert);
  assert.equal(alert.kind, "unconfirmed");
  assert.equal(alert.icon, "❓");
  assert.equal(alert.panelOnly, true);
  assert.equal(alert.title, "3 transactions need attention");
  assert.match(alert.body, /^1 missing a category, 2 with an unconfirmed category/);
  assert.match(alert.body, /Tap one to review/);
  assert.equal(alert.action.label, "Review transactions");
  assert.equal(alert.items.length, 3);
  assert.deepEqual(alert.items.map((i) => i.txId), ["t-miss", "t-sug", "t-old"]);
  assert.match(alert.items[0].label, /Nov 26 · Mystery Shop · \$22\.50 · No category/);
  assert.match(alert.items[1].label, /Nov 20 · Shell · \$40\.00 · Suggested: Gas/);
  assert.ok(!alert.dismiss);
});

test("the alert follows confirmCategories and setting a category", () => {
  let b = attentionBudget();
  b = confirmCategories(b, ["t-sug"]);
  let alert = collectReminders(b, month).find((r) => r.id === "unconfirmed-transactions");
  assert.equal(alert.title, "2 transactions need attention");
  assert.ok(!alert.items.some((i) => i.txId === "t-sug"));

  b = setTxCategory(b, "t-miss", "groc");
  alert = collectReminders(b, month).find((r) => r.id === "unconfirmed-transactions");
  assert.equal(alert.title, "1 transaction needs attention");
  assert.equal(alert.items[0].txId, "t-old");

  b = confirmCategories(b, ["t-old"]);
  assert.ok(!collectReminders(b, month).some((r) => r.id === "unconfirmed-transactions"));
});


test("the overspending alert names the category and the amount", () => {
  const budget = {
    accounts: [{ id: "chk", name: "Checking", type: "checking" }],
    categoryGroups: [{ id: "g", name: "Everyday" }],
    categories: [{ id: "groc", name: "Groceries", groupId: "g" }],
    monthlyBudgets: { [month]: { groc: 45 } },
    transactions: [
      { id: "s", type: "income", subtype: "starting_balance", amount: 100, accountId: "chk", date: `${month}-01` },
      { id: "x", type: "expense", amount: 62.45, accountId: "chk", categoryId: "groc", date: `${month}-02` },
    ],
  };
  const alert = collectReminders(budget, month).find((r) => r.kind === "overspend");
  assert.ok(alert);
  assert.match(alert.title, /^Groceries is \$17\.45 overspent in /);
  assert.equal(alert.action.label, "Cover overspending");
});

test("card payment alerts show for the current month, not past months", () => {
  const b = {
    accounts: [], categories: [{ id: "pay", name: "Visa payment", creditCardId: "cc" }, { id: "food", name: "Food" }],
    creditCards: [{ id: "cc", name: "Visa", balance: 0 }],
    transactions: [{ id: "t1", accountId: "cc", date: "2020-01-05", amount: 500, type: "expense", categoryId: "food" }],
    monthlyBudgets: {}, inflows: {},
  };
  assert.equal(collectReminders(b, "2020-01").filter((r) => r.kind === "cc").length, 0);
  assert.equal(collectReminders(b).filter((r) => r.kind === "cc").length, 1);
});

test("the + counts fix-now alerts, leaving out transactions the tab badge already counts", () => {
  const notes = [{ kind: "unconfirmed" }, { kind: "overspend" }, { kind: "cc" }, { kind: "reconcile" }, { kind: "merge" }];
  const s = alertSummary(notes);
  assert.deepEqual(s.fix.map((n) => n.kind), ["overspend", "cc"]);
  assert.equal(s.later, 2);
  assert.equal(s.total, 5);
});
