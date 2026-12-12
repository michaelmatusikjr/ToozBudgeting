import { test } from "node:test";
import assert from "node:assert/strict";
import { convertYnab } from "../tools/ynab-import/convert.mjs";
import { checkAgainstYnab, previewTotals } from "../tools/ynab-import/check.mjs";
import { importData, explode } from "../js/store.js";
import { SYNC_KINDS } from "../js/syncmerge.js";
import { RTA } from "../js/util.js";

const k = (d) => Math.round(d * 1000);
const cat = (id, name, extra = {}) => ({ id, name, hidden: false, deleted: false, ...extra });
const mcat = (id, name, balance, budgeted, activity) => ({ id, name, balance: k(balance), budgeted: k(budgeted), activity: k(activity) });
const tx = (id, date, account_id, amount, extra = {}) => ({ id, date, account_id, amount: k(amount), cleared: "cleared", deleted: false, payee_name: "Shop", memo: null, ...extra });

// Aug 31: checking 3000, savings 1000, Visa owes 400. Carried in: Groceries 200, Fun 100, Visa payment 250 (RTA 3450).
// Sept: assign Groceries 100, paycheck 2000, groceries 100 on the Visa, pay the Visa 150. Oct: groceries 50, a split 80.
function sample() {
  return {
    plan: { id: "plan1", name: "Home" },
    accounts: [
      { id: "chk", name: "Checking", type: "checking", on_budget: true, closed: false, deleted: false, balance: k(4720) },
      { id: "sav", name: "Savings", type: "savings", on_budget: true, closed: false, deleted: false, balance: k(1000) },
      { id: "visa", name: "Visa", type: "creditCard", on_budget: true, closed: false, deleted: false, balance: k(-350) },
      { id: "old", name: "Old", type: "checking", on_budget: true, closed: true, deleted: false, balance: 0 },
      { id: "house", name: "House", type: "otherAsset", on_budget: false, closed: false, deleted: false, balance: k(300000) },
    ],
    categoryGroups: [
      { id: "int", name: "Internal Master Category", hidden: false, deleted: false, categories: [cat("rta", "Inflow: Ready to Assign"), cat("unc", "Uncategorized")] },
      { id: "g1", name: "Frequent", hidden: false, deleted: false, categories: [cat("gro", "Groceries", { goal_type: "MF", goal_target: k(400) }), cat("fun", "Fun")] },
      { id: "g2", name: "Credit Card Payments", hidden: false, deleted: false, categories: [cat("visaPay", "Visa")] },
    ],
    transactions: [
      tx("t0", "2026-08-20", "chk", -999),
      tx("t1", "2026-09-05", "chk", 2000, { category_id: "rta", payee_name: "Payroll" }),
      tx("t2", "2026-09-06", "visa", -100, { category_id: "gro" }),
      tx("t3", "2026-09-20", "chk", -150, { transfer_account_id: "visa", transfer_transaction_id: "t4", payee_name: "Transfer : Visa" }),
      tx("t4", "2026-09-20", "visa", 150, { transfer_account_id: "chk", transfer_transaction_id: "t3", payee_name: "Transfer : Checking", cleared: "reconciled" }),
      tx("t5", "2026-10-03", "chk", -50, { category_id: "gro" }),
      tx("t6", "2026-10-10", "chk", -80, { subtransactions: [{ id: "s1", amount: k(-30), category_id: "gro" }, { id: "s2", amount: k(-50), category_id: "fun" }] }),
      tx("t7", "2026-10-11", "chk", 0, { category_id: "fun", deleted: true }),
    ],
    months: {
      "2026-09": { to_be_budgeted: 0, categories: [mcat("rta", "Inflow: Ready to Assign", 0, 0, 0), mcat("gro", "Groceries", 200, 100, -100), mcat("fun", "Fun", 100, 0, 0), mcat("visaPay", "Visa", 200, 0, -50)] },
      "2026-10": { to_be_budgeted: k(5350), categories: [mcat("gro", "Groceries", 120, 0, -80), mcat("fun", "Fun", 50, 0, -50), mcat("visaPay", "Visa", 200, 0, 0)] },
    },
  };
}

function build(y = sample()) {
  const out = convertYnab(y, { start: "2026-09-01", prefix: "p-", now: "2026-12-11T00:00:00Z" });
  const state = importData({ app: "ToozBudgeting", schemaVersion: 1, budgets: [out.budget] });
  return { ...out, y, state, built: state.budgets[0] };
}

test("YNAB import starts each account on Aug 31 and keeps everything from Sept 1", () => {
  const { built } = build();
  const open = built.transactions.filter((t) => t.subtype === "starting_balance");
  assert.deepEqual(open.map((t) => [t.accountId, t.date, t.type, t.amount]).sort(), [
    ["p-chk", "2026-08-31", "income", 3000], ["p-sav", "2026-08-31", "income", 1000], ["p-visa", "2026-08-31", "expense", 400],
  ]);
  assert.equal(built.accounts.length, 2, "the closed empty account and the tracking account are left out");
  assert.equal(built.transactions.length, 3 + 6, "starting balances plus Sept-on, minus the August and deleted lines");
  assert.deepEqual(built.monthlyBudgets["2026-08"], { "p-gro": 200, "p-fun": 100, "p-visaPay": 250 });
  assert.deepEqual(built.monthlyBudgets["2026-09"], { "p-gro": 100 });
  const pay = built.transactions.filter((t) => t.type === "payment");
  assert.equal(pay.length, 2);
  assert.equal(pay.find((t) => t.accountId === "p-chk").categoryId, "p-visaPay");
  assert.equal(built.transactions.find((t) => t.id === "p-t1").type, "income");
  assert.deepEqual(built.categories.find((c) => c.id === "p-gro").goal, { type: "monthly", target: 400 });
  assert.equal(built.categories.find((c) => c.id === "p-visaPay").creditCardId, "p-visa");
});

test("YNAB import matches YNAB's balances, categories and Ready to Assign", () => {
  const { built, y, map } = build();
  const r = checkAgainstYnab(built, y, { map, start: "2026-09-01", today: "2026-10" });
  assert.deepEqual(r.catOff, []);
  assert.equal(r.accounts.match, 3);
  assert.equal(r.rta.got, 5350);
  assert.equal(r.money, null);
  assert.equal(r.ok, true);
});

test("YNAB import notices when the numbers don't match", () => {
  const y = sample();
  y.months["2026-10"].categories[1].balance = k(49);
  const { built, map } = build(y);
  const r = checkAgainstYnab(built, y, { map, start: "2026-09-01", today: "2026-10" });
  assert.equal(r.ok, false);
  assert.equal(r.catOff.length, 1);
});

test("YNAB import's records are all kinds the server takes, in the new budget, with fresh ids", () => {
  const { state, built } = build();
  const recs = [...explode(state, new Map()).values()].filter((r) => SYNC_KINDS.has(r.kind));
  assert.ok(recs.length > 15);
  assert.ok(recs.every((r) => r.budgetId === built.id && built.id === "p-plan1"));
  const t = previewTotals(built);
  assert.deepEqual([t.startingCash, t.startingCardDebt, t.startingInCategories, t.transactions], [4000, 400, 550, 6]);
  assert.ok(built.transactions.filter((x) => x.splits).every((x) => x.splits.every((s) => s.categoryId !== RTA)));
});

test("YNAB import leaves out hidden categories and empty groups, unless a hidden one still holds money", () => {
  const y = sample();
  y.categoryGroups.push(
    { id: "g3", name: "Old Trips", hidden: true, deleted: false, categories: [cat("trip", "Trip")] },
    { id: "g4", name: "Hidden Categories", hidden: false, deleted: false, categories: [cat("tv", "TV", { hidden: true }), cat("tax", "Taxes", { hidden: true })] },
  );
  y.months["2026-09"].categories.push(mcat("trip", "Trip", 0, 0, 0), mcat("tv", "TV", 0, 0, 0), mcat("tax", "Taxes", 75, 0, 0));
  y.months["2026-10"].categories.push(mcat("tax", "Taxes", 75, 0, 0));
  y.accounts[0].balance += k(75);
  const { built, map, stats } = build(y);
  assert.deepEqual([stats.hiddenSkipped, stats.hiddenKept], [2, 1]);
  assert.ok(!built.categories.some((c) => c.id === "p-trip" || c.id === "p-tv"));
  assert.deepEqual(built.categoryGroups.map((g) => g.name), ["Frequent", "Credit Card Payments", "Hidden Categories"]);
  assert.equal(built.categories.find((c) => c.id === "p-tax").groupId, "p-hidden-group");
  const r = checkAgainstYnab(built, y, { map, start: "2026-09-01", today: "2026-10" });
  assert.equal(r.ok, true, "the 75 still in Taxes keeps the budget matching YNAB");
});

test("Auto-Assign test budgets show every step, and the second one has an expired goal", async () => {
  const { buildAutoAssignTests } = await import("../tools/ynab-import/testBudget.mjs");
  const { computeMonthAssignments, applyAssignments, expiredDateGoals } = await import("../js/mutate.js");
  const { globalFree, inflowsOf } = await import("../js/calc.js");
  const mk = "2026-12";
  const budgets = buildAutoAssignTests({ prefix: "t1-", mk, today: "2026-12-12" });
  const state = importData({ app: "ToozBudgeting", schemaVersion: 1, budgets, activeBudgetId: budgets[0].id });
  const [a, b] = state.budgets;
  assert.equal(expiredDateGoals(a, mk).length, 0);
  assert.equal(expiredDateGoals(b, mk).length, 1);
  const r = computeMonthAssignments(a, mk, a.monthlyBudgets, inflowsOf(a));
  assert.equal(r.assignments.length, 4);
  const am = Object.fromEntries(r.assignments.map((x) => [x.categoryId, x.amount]));
  const after = applyAssignments(a, mk, am);
  // Money left after the preview, so the savings sheet and then the next-months sheet appear.
  assert.ok(globalFree(after, mk) > 1000);
});
