import { test } from "node:test";
import assert from "node:assert/strict";
import { available, cardAside, cardsWithExtra, readyToAssign } from "../js/calc.js";
import { transferMoney } from "../js/mutate.js";
import { monthKey, nextMonth, RTA } from "../js/util.js";

const M = monthKey();
const budget = ({ aside = 0, card = [], pay = {} } = {}) => ({
  accounts: [{ id: "a", balance: 1000 }], creditCards: [{ id: "v", name: "Visa", balance: 0 }],
  categories: [{ id: "p", creditCardId: "v", rollover: "rollover", ...pay }, { id: "f", rollover: "rollover" }],
  monthlyBudgets: { [M]: { p: aside, f: 500 } },
  transactions: card.map((t, i) => ({ id: `t${i}`, accountId: "v", type: "expense", date: `${M}-01`, ...t })),
});
const start = { amount: 400, subtype: "starting_balance" };
const extra = (b) => cardAside(b, "v").extra;

test("extra is what a card holds beyond what it owes, never less than nothing", () => {
  assert.equal(extra(budget({ aside: 475, card: [start] })), 75);
  assert.equal(extra(budget({ aside: 400, card: [start] })), 0);
  assert.equal(extra(budget({ aside: 300, card: [start] })), 0);
  assert.equal(cardAside(budget({ aside: 475, card: [start] }), "v").held, 475);
  assert.equal(extra(budget({ aside: 475, card: [start, { amount: 60, categoryId: "f" }] })), 75, "a covered purchase brings its own money");
});

test("cash back and a paid-off card leave extra; an overpaid card doesn't", () => {
  assert.equal(extra(budget({ aside: 400, card: [start, { amount: -20, categoryId: RTA, isRefund: true }] })), 20);
  assert.equal(extra(budget({ aside: 50 })), 50);
  assert.equal(extra(budget({ card: [{ amount: 30, type: "payment", paymentLinkStatus: "broken" }] })), 0);
});

test("a purchase waiting for its category keeps its cover until it's picked", () => {
  const b = budget({ aside: 475, card: [start, { amount: 60 }] });
  assert.equal(extra(b), 15);
  const picked = { ...b, transactions: b.transactions.map((t) => (t.amount === 60 ? { ...t, categoryId: "f" } : t)) };
  assert.equal(extra(picked), 75);
});

test("no payment category, or an archived one, says nothing", () => {
  assert.equal(cardAside(budget({ pay: { archived: true } }), "v"), null);
  assert.equal(cardAside({ ...budget(), categories: [] }, "v"), null);
});

test("moving the extra out leaves exactly what is owed", () => {
  const b = budget({ aside: 475, card: [start] });
  const moved = { ...b, monthlyBudgets: { [M]: { p: 475 - extra(b), f: 575 } } };
  assert.deepEqual([cardAside(moved, "v").held, extra(moved)], [400, 0]);
});

test("a payment dated next month still needs its money", () => {
  const pay = { amount: 400, type: "payment", paymentLinkStatus: "broken", date: `${nextMonth(M)}-02` };
  assert.equal(extra(budget({ aside: 400, card: [start, pay] })), 0);
  assert.equal(extra(budget({ aside: 475, card: [start, pay] })), 75);
});

test("a refund waiting for its category isn't extra until it goes to Ready to Assign", () => {
  const refund = { amount: -25, isRefund: true };
  assert.equal(extra(budget({ aside: 400, card: [start, refund] })), 0);
  assert.equal(extra(budget({ aside: 400, card: [start, { ...refund, categoryId: "f", categoryConfirmed: false }] })), 0);
  assert.equal(extra(budget({ aside: 400, card: [start, { ...refund, categoryId: "f" }] })), 0);
  assert.equal(extra(budget({ aside: 400, card: [start, { ...refund, categoryId: RTA }] })), 25);
});

test("Start counts the cards that have extra, not archived ones", () => {
  const b = budget({ aside: 475, card: [start] });
  assert.equal(cardsWithExtra(b), 1);
  assert.equal(cardsWithExtra(budget({ aside: 400, card: [start] })), 0);
  assert.equal(cardsWithExtra({ ...b, creditCards: [{ ...b.creditCards[0], archived: true }] }), 0);
  const two = { ...b, creditCards: [...b.creditCards, { id: "w", name: "Amex", balance: 0 }], categories: [...b.categories, { id: "q", creditCardId: "w", rollover: "rollover" }], monthlyBudgets: { [M]: { ...b.monthlyBudgets[M], q: 5 } } };
  assert.equal(cardsWithExtra(two), 2);
});

test("Move it's moves take the extra to Ready to Assign and a category, and leave the card covered", () => {
  const b = budget({ aside: 475, card: [start] });
  const free = readyToAssign(b, M);
  const after = transferMoney(b, M, [{ from: "p", fromMonth: M, to: null, toMonth: M, amount: 45 }, { from: "p", fromMonth: M, to: "f", toMonth: M, amount: 30 }]);
  assert.deepEqual([cardAside(after, "v").held, extra(after), available(after, "f", M)], [400, 0, 530]);
  assert.equal(Math.round((readyToAssign(after, M) - free) * 100), 4500);
});
