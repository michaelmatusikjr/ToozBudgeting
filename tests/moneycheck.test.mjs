/** The money check: bank cash plus card credit must equal what is in the categories plus Ready to Assign. */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../js/mutate.js?v=1110";
import * as C from "../js/calc.js?v=1110";
import { RTA } from "../js/util.js?v=1110";

function base() {
  const groups = [{ id: "g1", name: "Everyday" }];
  const categories = ["Groceries", "Gas"].map((n, i) => ({ id: "c" + i, groupId: "g1", name: n }));
  const b = M.finishWizard({ name: "T", accounts: [{ id: "chk", name: "Checking", balance: 1000 }], creditCards: [{ id: "visa", name: "Visa", balance: 0 }], groups, categories });
  b.transactions = b.transactions.map((t) => ({ ...t, date: "2026-09-01" }));
  return M.normalizeBudget(b);
}
const add = (b, form) => { const r = M.addTransaction(b, form); assert.ok(!r.error, r.error); return r.budget; };
const TODAY = "2026-12";

function busy() {
  let b = base();
  b = M.setAssigned(b, "2026-09", "c0", 300);
  b = M.setAssigned(b, "2026-09", "c1", 100);
  b = add(b, { date: "2026-09-05", accountId: "chk", amount: 120, categoryId: "c0", payee: "Grocer", type: "expense" });
  // Card spending, half of it funded, then paid off.
  b = add(b, { date: "2026-09-10", accountId: "visa", amount: 80, categoryId: "c1", payee: "Gas Co", type: "expense" });
  b = add(b, { date: "2026-09-12", accountId: "visa", amount: 60, categoryId: "c1", payee: "Gas Co", type: "expense" });
  b = add(b, { date: "2026-10-03", accountId: "visa", amount: 100, categoryId: "__pay_from__chk", payee: "Payment" });
  b = add(b, { date: "2026-10-04", accountId: "chk", amount: 900, categoryId: RTA, payee: "Paycheck" });
  // Cash overspending carries; a card refund and cash back.
  b = add(b, { date: "2026-10-08", accountId: "chk", amount: 400, categoryId: "c0", payee: "Big shop", type: "expense" });
  b = add(b, { date: "2026-10-09", accountId: "visa", amount: -20, categoryId: "c1", payee: "Gas Co refund", type: "expense" });
  b = add(b, { date: "2026-10-10", accountId: "visa", amount: 15, categoryId: RTA, payee: "Cashback" });
  b = M.setAssigned(b, "2026-11", "c0", 200);
  // Spending with no category yet.
  b = add(b, { date: "2026-11-02", accountId: "chk", amount: 33, payee: "Mystery", type: "expense" });
  return b;
}

test("the money check balances on an everyday budget: cards, payments, overspending, refunds, cash back, uncategorized", () => {
  const b = busy();
  for (const mk of ["2026-09", "2026-10", "2026-11", "2026-12"]) assert.equal(C.moneyGap(b, mk, TODAY), 0, mk);
  assert.equal(C.moneyCheck(b, TODAY), null);
});

test("the money check names the first month that stops adding up", () => {
  const b = busy();
  // Income on an account that no longer exists: it reaches Ready to Assign but no account holds it.
  const bad = { ...b, transactions: [...b.transactions, { id: "ghost", date: "2026-10-20", accountId: "gone", type: "income", amount: 50, payee: "Ghost" }] };
  assert.deepEqual(C.moneyCheck(bad, TODAY), { month: "2026-10", gap: -50 });
});

test("the money check shows up in the alerts only when the books are off", async () => {
  const { collectReminders } = await import("../js/notify.js?v=1110");
  const b = busy();
  assert.ok(!collectReminders(b, TODAY).some((r) => r.kind === "moneycheck"));
  const bad = { ...b, transactions: [...b.transactions, { id: "ghost", date: "2026-10-20", accountId: "gone", type: "income", amount: 50, payee: "Ghost" }] };
  const alert = collectReminders(bad, TODAY).find((r) => r.kind === "moneycheck");
  assert.ok(alert);
  assert.equal(alert.targetMonth, "2026-10");
  assert.match(alert.body, /\$50\.00 less/);
});
