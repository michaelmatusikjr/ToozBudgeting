// A small, clean made-up budget for scenarios about amounts.
import * as M from "../js/mutate.js"; import * as U from "../js/util.js"; import { buildSampleBudget } from "../tests/fixtures/sampleBudget.mjs";
export { M, U };
export const M0 = U.monthKey(), T = U.todayKey();
export const plus = (n) => U.addDays(T, n);
export function small(change, today = T) {
  const s = buildSampleBudget();
  let b = M.finishWizard({ name: "Home budget", ownerId: s.activeUserId, accounts: [{ name: "Checking", type: "checking", balance: 3000 }, { name: "Savings", type: "savings", balance: 2000 }], creditCards: [{ name: "Visa", balance: 0 }, { name: "Amex", balance: 0 }],
    groups: [{ id: "g1", name: "Everyday" }, { id: "g2", name: "Bills" }], categories: [{ id: "groc", groupId: "g1", name: "Groceries" }, { id: "dine", groupId: "g1", name: "Dining Out" }, { id: "gas", groupId: "g1", name: "Gas" }, { id: "rent", groupId: "g2", name: "Rent" }, { id: "elec", groupId: "g2", name: "Electric" }] });
  b = { ...b, monthCardSeen: M0, firstSteps: false };
  const id = (n) => [...b.accounts, ...b.creditCards].find((a) => a.name === n).id;
  const pay = (n) => b.categories.find((c) => c.creditCardId === id(n)).id;
  const x = { id, pay, add: (f) => { const r = M.addTransaction(b, { date: today, ...f }); if (r.error) throw new Error(r.error); b = r.budget; return b.transactions; }, assign: (c, n, m = M0) => { b = M.setAssigned(b, m, c, n); }, up: (fn) => { b = fn(b); }, get b() { return b; } };
  for (const [c, n] of [["groc", 600], ["dine", 200], ["gas", 150], ["rent", 1200], ["elec", 120]]) x.assign(c, n);
  change?.(x);
  return { ...s, budgets: [b], activeBudgetId: b.id };
}
