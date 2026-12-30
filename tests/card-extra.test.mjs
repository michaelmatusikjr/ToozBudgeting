import { test } from "node:test";
import assert from "node:assert/strict";
import { cardAside } from "../js/calc.js";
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
