import { test } from "node:test";
import assert from "node:assert/strict";
import { freshBudgetShell, addAccount, addCreditCard, addCategory, addTransaction, normalizeBudget, setAssigned, setTxCategory } from "../js/mutate.js";
import { available, ccMismatches } from "../js/calc.js";
import { collectReminders } from "../js/notify.js";
import { monthKey, todayKey, RTA } from "../js/util.js";

const M = monthKey();
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `expected ${b}, got ${a}`);
const kinds = (b) => collectReminders(b, M).map((r) => r.kind);

/** 21.03 of groceries on the card, all set aside, and one more purchase still at the bank. */
function fixture({ groceries = 100, ...waiting } = {}) {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 0 });
  b = addCreditCard(b, { name: "Visa", balance: 0 });
  b = { ...b, categoryGroups: [...b.categoryGroups, { id: "g1", name: "Everyday" }] };
  b = addCategory(b, { name: "Groceries", groupId: "g1" }).budget;
  b = addCategory(b, { name: "Gifts", groupId: "g1" }).budget;
  const id = (name) => b.categories.find((c) => c.name === name).id;
  const f = { card: b.creditCards[0].id, food: id("Groceries"), gifts: id("Gifts"), pay: b.categories.find((c) => c.creditCardId).id };
  b = addTransaction(b, { date: `${M}-01`, payee: "Pay", amount: 1000, accountId: b.accounts[0].id, categoryId: RTA }).budget;
  b = setAssigned(b, M, f.food, groceries);
  b = addTransaction(b, { date: `${M}-01`, payee: "Walmart", amount: 21.03, accountId: f.card, categoryId: f.food }).budget;
  const tx = { id: "dt", type: "expense", date: todayKey(), payee: "Dollar Tree", amount: 1.35, accountId: f.card, pending: true, ...waiting };
  if (tx.categoryConfirmed === false) tx.categoryId = f.food;
  return { ...f, b: { ...b, transactions: [...b.transactions, tx] } };
}

test("a card purchase waiting for its category is not a short payment", () => {
  for (const waiting of [{ categoryConfirmed: false }, {}]) {
    const f = fixture(waiting);
    assert.ok(!kinds(f.b).includes("cc"));
    assert.ok(kinds(f.b).includes("unconfirmed"));
    const picked = setTxCategory(f.b, "dt", f.food);
    assert.ok(!kinds(picked).includes("cc"));
    near(available(picked, f.pay, M), 22.38);
  }
});

test("once picked, a category without the money still says the card is short", () => {
  const f = fixture({ groceries: 21.03, categoryConfirmed: false });
  assert.ok(!kinds(f.b).includes("cc"));
  const [m] = ccMismatches(setTxCategory(f.b, "dt", f.food), M);
  near(m.short, 1.35);
});

test("a real shortage is still said, without the waiting purchase in it", () => {
  const f = fixture({ categoryConfirmed: false });
  const b = addTransaction(f.b, { date: todayKey(), payee: "Shop", amount: 10, accountId: f.card, categoryId: f.gifts }).budget;
  const [m] = ccMismatches(b, M);
  near(m.short, 10);
  near(m.need, 10);
  near(m.waiting, 1.35);
  // Covering what it says, then picking the category, leaves exactly what is owed.
  const done = setTxCategory(setAssigned(b, M, f.pay, m.need), "dt", f.food);
  near(available(done, f.pay, M), 32.38);
});

test("a waiting refund does not hide a shortage, and an opening card balance is not waiting", () => {
  const f = fixture({ amount: -5, isRefund: true });
  const b = addTransaction(f.b, { date: todayKey(), payee: "Shop", amount: 10, accountId: f.card, categoryId: f.gifts }).budget;
  near(ccMismatches(b, M)[0].short, 5);
  const o = fixture({ subtype: "starting_balance" });
  near(ccMismatches(o.b, M)[0].short, 1.35);
});
