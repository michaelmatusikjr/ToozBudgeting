import { test } from "node:test";
import assert from "node:assert/strict";
import { overspentMonths, ccMismatches } from "../js/calc.js";
import { goalNeedOf } from "../js/fundone.js";
import { monthKey, prevMonth } from "../js/util.js";

const now = monthKey(), last = prevMonth(now);
const budget = (assigned, card = 0) => ({
  accounts: [{ id: "a", type: "checking", balance: 1000 }],
  creditCards: [{ id: "v", name: "Visa", balance: 0 }],
  categories: [{ id: "gas", name: "Gas" }, { id: "pay", name: "Visa Payment", creditCardId: "v" }],
  monthlyBudgets: assigned ? { [now]: { gas: assigned } } : {},
  transactions: [
    { id: "1", type: "expense", accountId: "a", categoryId: "gas", amount: 247, date: `${last}-10` },
    ...(card ? [{ id: "2", type: "expense", accountId: "v", categoryId: "gas", amount: card, date: `${last}-11` }] : []),
  ],
});
const months = (b) => overspentMonths(b).map((o) => o.month);

test("last month's overspending is asked about until this month makes it up", () => {
  assert.deepEqual(months(budget(0)), [last, now]);
  assert.deepEqual(months(budget(100)), [now]);
  assert.deepEqual(months(budget(247)), []);
});

test("card debt left behind is still asked about, then as a short card once the cash part is made up", () => {
  assert.deepEqual(months(budget(0, 52)), [last, now]);
  assert.deepEqual(months(budget(247, 52)), []);
  assert.equal(ccMismatches(budget(247, 52), now)[0].need, 52);
  const paid = budget(247, 52);
  paid.transactions.push({ id: "3", type: "transfer", accountId: "v", transferAccountId: "a", amount: -52, date: `${last}-20` });
  assert.equal(ccMismatches(paid, now)[0].short, 52);
  const onlyCard = budget(0, 52);
  onlyCard.transactions.shift();
  assert.deepEqual(months(onlyCard), [last]);
});

test("a goal whose month has passed asks for nothing", () => {
  const cat = { id: "c", goal: { type: "date", target: 5000, targetDate: last } };
  assert.equal(goalNeedOf(cat, { available: { c: 600 }, budgeted: {} }, now), 0);
  assert.equal(goalNeedOf(cat, { available: { c: 600 }, budgeted: {} }, last), 4400);
});

test("a card that owes nothing isn't called short on its payment", async () => {
  const { collectReminders } = await import("../js/notify.js");
  const b = budget(247, 52);
  b.transactions.push({ id: "3", type: "transfer", accountId: "v", transferAccountId: "a", amount: -52, date: `${last}-20` });
  const alert = collectReminders(b, now).find((n) => n.kind === "cc");
  assert.equal(alert.title, "Visa was paid $52.00 more than was set aside");
});
