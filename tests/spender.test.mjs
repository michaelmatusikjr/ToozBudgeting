import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCommit, spenderOwns } from "../js/spender.js";
import { isViewOnlyBudget, isSpenderBudget } from "../js/account.js";

const acct = (access, householdRole = "member") => ({ token: "t", me: { user: { id: "u-me" }, householdRole, role: householdRole, access } });
const budget = (over = {}) => ({
  id: "B", name: "Family", categories: [{ id: "c1" }], payees: [{ id: "p1", name: "Kroger", suggestedCategoryId: "" }],
  pendingDuplicates: [], transactions: [
    { id: "mine", amount: 5, addedBy: "u-me" },
    { id: "theirs", amount: 9, addedBy: "u-other" },
  ], t: 1, ...over,
});
const state = (b = budget()) => ({ activeBudgetId: "B", budgets: [b] });
const withB = (s, patch) => ({ ...s, budgets: [{ ...s.budgets[0], ...patch, t: 2 }] });

test("a Spender can add a transaction, and it is stamped as theirs", () => {
  const s = state();
  const next = withB(s, { transactions: [...s.budgets[0].transactions, { id: "new", amount: 3 }], payees: [...s.budgets[0].payees, { id: "p2", name: "Target" }] });
  const r = checkCommit(acct({ B: "spender" }), s, next);
  assert.equal(r.refused, undefined);
  const tx = r.next.budgets[0].transactions.find((t) => t.id === "new");
  assert.equal(tx.addedBy, "u-me");
  assert.deepEqual(r.next.budgets[0].payees.map((p) => p.id), ["p1", "p2"]);
});

test("a Spender can edit or delete their own transaction but not someone else's", () => {
  const s = state();
  const [mine, theirs] = s.budgets[0].transactions;
  const editMine = checkCommit(acct({ B: "spender" }), s, withB(s, { transactions: [{ ...mine, amount: 6 }, theirs] }));
  assert.equal(editMine.refused, undefined);
  const delMine = checkCommit(acct({ B: "spender" }), s, withB(s, { transactions: [theirs] }));
  assert.equal(delMine.refused, undefined);
  const editTheirs = checkCommit(acct({ B: "spender" }), s, withB(s, { transactions: [mine, { ...theirs, amount: 1 }] }));
  assert.match(editTheirs.refused, /only the transactions you added/);
  const delTheirs = checkCommit(acct({ B: "spender" }), s, withB(s, { transactions: [mine] }));
  assert.match(delTheirs.refused, /only the transactions you added/);
});

test("a Spender can't change the budget itself, but a budget owner can", () => {
  const s = state();
  const next = withB(s, { categories: [{ id: "c1", name: "Food" }] });
  assert.match(checkCommit(acct({ B: "spender" }), s, next).refused, /As a Spender in Family/);
  assert.equal(checkCommit(acct({ B: "owner" }), s, next).refused, undefined);
  assert.equal(checkCommit(acct({ B: "spender" }, "owner"), s, next).refused, undefined, "the account owner edits every budget");
  assert.match(checkCommit(acct({ B: "spender" }), s, { ...s, budgets: [] }).refused, /As a Spender/);
});

test("a Spender's change leaves existing payees and the duplicate check as they were", () => {
  const s = state();
  const next = withB(s, {
    transactions: [...s.budgets[0].transactions, { id: "new", amount: 3 }],
    payees: [{ id: "p1", name: "Kroger", suggestedCategoryId: "c1" }],
    pendingDuplicates: [{ a: "new", b: "mine" }],
  });
  const r = checkCommit(acct({ B: "spender" }), s, next).next.budgets[0];
  assert.equal(r.payees[0], s.budgets[0].payees[0]);
  assert.equal(r.pendingDuplicates, s.budgets[0].pendingDuplicates);
});

test("View only refuses every budget change; guests and other budgets are not limited", () => {
  const s = state();
  const next = withB(s, { transactions: [] });
  assert.match(checkCommit(acct({ B: "viewer" }), s, next).refused, /view-only access to Family/);
  assert.equal(checkCommit(null, s, next).next, next);
  const two = { activeBudgetId: "B", budgets: [budget(), budget({ id: "C", name: "Mine" })] };
  const changeC = { ...two, budgets: [two.budgets[0], { ...two.budgets[1], categories: [] }] };
  assert.equal(checkCommit(acct({ B: "spender", C: "owner" }), two, changeC).refused, undefined);
});

test("new transactions are stamped for everyone signed in, and nothing changes for non-budget edits", () => {
  const s = state();
  const r = checkCommit(acct({ B: "owner" }), s, withB(s, { transactions: [{ id: "x", amount: 1 }] }));
  assert.equal(r.next.budgets[0].transactions[0].addedBy, "u-me");
  const users = { ...s, users: [] };
  assert.equal(checkCommit(acct({ B: "spender" }), s, users).next, users);
});

test("spenderOwns and the read-only checks", () => {
  const a = acct({ B: "spender", F: "member" });
  assert.equal(spenderOwns(a, "B", null), true);
  assert.equal(spenderOwns(a, "B", { id: "1", addedBy: "u-me" }), true);
  assert.equal(spenderOwns(a, "B", { id: "1", addedBy: "u-other" }), false);
  assert.equal(spenderOwns(a, "F", { id: "1", addedBy: "u-me" }), false);
  assert.equal(isViewOnlyBudget(a, "B"), true);
  assert.equal(isSpenderBudget(a, "B"), true);
  assert.equal(isViewOnlyBudget(a, "F"), false);
});
