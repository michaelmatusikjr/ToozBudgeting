import { test } from "node:test";
import assert from "node:assert/strict";
import {
  freshBudgetShell, addAccount, addCreditCard, addCategory, addTransaction, normalizeBudget,
  setAssigned, replaceTransaction, deleteTransactions, reconcileAccount,
} from "../js/mutate.js?v=154";
import { available, readyToAssign, accountBalances, budgetSnapshot } from "../js/calc.js?v=154";
import { makePayFrom, RTA, todayKey } from "../js/util.js?v=154";

const M = "2026-11";
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.005, `${msg || ""} expected ${b}, got ${a}`);

function fixture({ income = 1000 } = {}) {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 0 });
  b = addCreditCard(b, { name: "Visa", balance: 0 });
  b = { ...b, categoryGroups: [...b.categoryGroups, { id: "g1", name: "Everyday" }] };
  b = addCategory(b, { name: "Groceries", groupId: "g1" }).budget;
  b = addCategory(b, { name: "Dining", groupId: "g1" }).budget;
  const chk = b.accounts[0].id;
  const card = b.creditCards[0].id;
  const pay = b.categories.find((c) => c.creditCardId === card).id;
  const groceries = b.categories.find((c) => c.name === "Groceries").id;
  const dining = b.categories.find((c) => c.name === "Dining").id;
  if (income) b = addTransaction(b, { date: `${M}-01`, payee: "Pay", amount: income, accountId: chk, categoryId: RTA }).budget;
  return { b, chk, card, pay, groceries, dining };
}
const buy = (b, f, amount, extra = {}) => addTransaction(b, { date: `${M}-05`, payee: "Store", amount, accountId: f.card, categoryId: f.groceries, ...extra }).budget;
const rta = (b) => readyToAssign(b, M);
const avail = (b, id) => available(b, id, M);

test("funded card spending moves into the payment category without touching RTA or assigned", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 100);
  b = buy(b, f, 100);
  near(rta(b), 900, "RTA");
  near(avail(b, f.groceries), 0, "groceries");
  near(avail(b, f.pay), 100, "payment");
  near(accountBalances(b)[f.chk], 1000, "checking");
  near(accountBalances(b)[f.card], 100, "card owed");
  assert.equal(b.monthlyBudgets[M]?.[f.pay], undefined);
  assert.equal(budgetSnapshot(b, M).activity[f.pay], -100);
  // Deleting the purchase leaves nothing behind in assigned.
  const del = deleteTransactions(b, [b.transactions.find((t) => t.accountId === f.card && t.amount === 100).id]);
  assert.equal(del.monthlyBudgets[M]?.[f.pay], undefined);
  near(avail(del, f.pay), 0);

  // One payment entered on the bank side creates and links both sides.
  const paid = addTransaction(b, { date: `${M}-10`, payee: "", amount: 100, accountId: f.chk, categoryId: f.pay }).budget;
  const pays = paid.transactions.filter((t) => t.type === "payment");
  assert.equal(pays.length, 2);
  assert.ok(pays.every((t) => t.paymentLinkStatus === "linked"));
  assert.equal(pays[0].paymentLinkId, pays[1].id);
  assert.equal(pays[1].paymentLinkId, pays[0].id);
  const cardSide = pays.find((t) => t.accountId === f.card);
  assert.equal(cardSide.paymentFromAccountId, f.chk);
  assert.equal(cardSide.categoryId, undefined);
  assert.equal(cardSide.bankId, undefined);
  near(accountBalances(paid)[f.chk], 900, "checking");
  near(accountBalances(paid)[f.card], 0, "card owed");
  near(avail(paid, f.pay), 0, "payment");
  near(rta(paid), 900, "RTA");
});

test("a payment entered on the card side also creates the bank side", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 100);
  b = buy(b, f, 100);
  b = addTransaction(b, { date: `${M}-10`, amount: 100, accountId: f.card, categoryId: makePayFrom(f.chk) }).budget;
  const pays = b.transactions.filter((t) => t.type === "payment");
  assert.equal(pays.length, 2);
  const bank = pays.find((t) => t.accountId === f.chk);
  assert.equal(bank.categoryId, f.pay);
  assert.ok(pays.every((t) => t.paymentLinkStatus === "linked"));
  near(accountBalances(b)[f.chk], 900);
  near(accountBalances(b)[f.card], 0);
  near(avail(b, f.pay), 0);
});

test("an existing unmatched counterpart is linked, not duplicated; unknown accounts stay broken", () => {
  const f = fixture();
  let b = addTransaction(f.b, { date: `${M}-10`, amount: 50, accountId: f.card, categoryId: makePayFrom("") }).budget;
  assert.equal(b.transactions.filter((t) => t.type === "payment").length, 1);
  assert.equal(b.transactions.find((t) => t.type === "payment").paymentLinkStatus, "broken");
  b = addTransaction(b, { date: `${M}-12`, amount: 50, accountId: f.chk, categoryId: f.pay }).budget;
  const pays = b.transactions.filter((t) => t.type === "payment");
  assert.equal(pays.length, 2);
  assert.ok(pays.every((t) => t.paymentLinkStatus === "linked"));
});

test("partial funding: assigned 40 on a 100 purchase", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 40);
  b = buy(b, f, 100);
  near(avail(b, f.groceries), -60, "groceries");
  near(avail(b, f.pay), 40, "payment");
  near(rta(b), 960, "RTA");
});

test("later money in the same month funds earlier credit overspending", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 40);
  b = buy(b, f, 100);
  near(avail(b, f.pay), 40);
  // A later categorized refund to groceries on the bank.
  const withRefund = addTransaction(b, { date: `${M}-20`, payee: "Friend", amount: 30, accountId: f.chk, categoryId: f.groceries, isRefund: true }).budget;
  near(avail(withRefund, f.pay), 70, "after inflow");
  near(avail(withRefund, f.groceries), -30, "groceries");
  // Assigning later in the month counts too, because assigned is month-level.
  const more = setAssigned(b, M, f.groceries, 90);
  near(avail(more, f.pay), 90, "after assign");
  // A bank-side groceries outflow takes the money first.
  const cash = addTransaction(more, { date: `${M}-21`, payee: "Market", amount: 50, accountId: f.chk, categoryId: f.groceries }).budget;
  near(avail(cash, f.pay), 40, "cash spending comes first");
});

test("a refund on a card moves debt reduction back out of the payment category", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 100);
  b = buy(b, f, 100);
  b = addTransaction(b, { date: `${M}-08`, payee: "Store", amount: 30, accountId: f.card, categoryId: f.groceries, isRefund: true }).budget;
  near(accountBalances(b)[f.card], 70);
  near(avail(b, f.groceries), 30);
  near(avail(b, f.pay), 70, "payment tracks owed");
});

test("card credit balances: the cash-like part of a purchase is not moved", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 200);
  b = buy(b, f, 100);
  b = addTransaction(b, { date: `${M}-10`, amount: 150, accountId: f.chk, categoryId: f.pay }).budget;
  near(accountBalances(b)[f.card], -50, "overpaid");
  near(avail(b, f.pay), -50);
  const next = addTransaction(b, { date: `${M}-12`, payee: "Store", amount: 80, accountId: f.card, categoryId: f.groceries }).budget;
  near(accountBalances(next)[f.card], 30);
  // 30 of debt is new; 50 came out of the card credit.
  near(avail(next, f.groceries), 20);
  near(avail(next, f.pay), 130 - 150, "only debt moves");

  // Cash-first: if the category is short, the cash-like part is paid before debt is funded.
  let tight = setAssigned(f.b, M, f.groceries, 100);
  tight = buy(tight, f, 100);
  tight = addTransaction(tight, { date: `${M}-10`, amount: 150, accountId: f.chk, categoryId: f.pay }).budget;
  tight = addTransaction(tight, { date: `${M}-12`, payee: "Store", amount: 80, accountId: f.card, categoryId: f.groceries }).budget;
  near(avail(tight, f.groceries), -80);
  near(avail(tight, f.pay), 50 - 150, "funded reduced by the overspend");
});

test("opening card balance does not touch RTA or the payment category", () => {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 10000 });
  b = addCreditCard(b, { name: "Visa", balance: 500 });
  const card = b.creditCards[0];
  const pay = b.categories.find((c) => c.creditCardId === card.id);
  const mk = todayKey().slice(0, 7);
  near(readyToAssign(b, mk), 10000, "RTA");
  near(available(b, pay.id, mk), 0, "payment");
  near(accountBalances(b)[card.id], 500, "owed");
  const start = b.transactions.find((t) => t.accountId === card.id);
  assert.equal(start.categoryId, null);
  assert.deepEqual(b.monthlyBudgets, {});
});

test("editing a linked payment updates the partner instead of duplicating it", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 100);
  b = buy(b, f, 100);
  b = addTransaction(b, { date: `${M}-10`, amount: 60, accountId: f.chk, categoryId: f.pay }).budget;
  const bankSide = b.transactions.find((t) => t.type === "payment" && t.accountId === f.chk);
  const res = replaceTransaction(b, bankSide.id, { date: `${M}-11`, amount: 100, accountId: f.chk, categoryId: f.pay, payee: "" });
  assert.equal(res.error, undefined);
  const pays = res.budget.transactions.filter((t) => t.type === "payment");
  assert.equal(pays.length, 2);
  assert.ok(pays.every((t) => t.paymentLinkStatus === "linked" && Math.abs(t.amount) === 100 && t.date === `${M}-11`));
  near(accountBalances(res.budget)[f.card], 0);
  near(accountBalances(res.budget)[f.chk], 900);
  // Same for the card side.
  const cardSide = pays.find((t) => t.accountId === f.card);
  const res2 = replaceTransaction(res.budget, cardSide.id, { date: `${M}-12`, amount: 40, accountId: f.card, categoryId: makePayFrom(f.chk), payee: "" });
  const pays2 = res2.budget.transactions.filter((t) => t.type === "payment");
  assert.equal(pays2.length, 2);
  assert.ok(pays2.every((t) => t.paymentLinkStatus === "linked" && Math.abs(t.amount) === 40));
});

test("a one-sided card payment still reduces the payment category once", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 100);
  b = buy(b, f, 100);
  b = addTransaction(b, { date: `${M}-10`, amount: 30, accountId: f.card, categoryId: makePayFrom("") }).budget;
  near(avail(b, f.pay), 70);
  // A bank-to-card transfer is a payment; a card-to-bank transfer is a cash advance.
  const t1 = addTransaction(b, { date: `${M}-11`, amount: 20, accountId: f.chk, transferAccountId: f.card }).budget;
  near(avail(t1, f.pay), 50);
  const t2 = addTransaction(b, { date: `${M}-11`, amount: 20, accountId: f.card, transferAccountId: f.chk }).budget;
  near(avail(t2, f.pay), 70);
});

test("reconciling a card adjustment changes the balance, not assigned", () => {
  const f = fixture();
  const b = reconcileAccount(f.b, f.card, `${M}-15`, 25);
  assert.deepEqual(b.monthlyBudgets, {});
  near(accountBalances(b)[f.card], 25);
});

test("preview assignments are cached apart from saved ones", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 40);
  b = buy(b, f, 100);
  near(avail(b, f.pay), 40);
  const preview = { ...b.monthlyBudgets, [M]: { ...b.monthlyBudgets[M], [f.groceries]: 100 } };
  near(available(b, f.pay, M, preview), 100);
  near(avail(b, f.pay), 40);
});

test("negative category rollover is carried in view but not used as funding next month", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 40);
  b = buy(b, f, 100); // -60 carried
  const N = "2026-12";
  b = setAssigned(b, N, f.groceries, 100);
  near(available(b, f.groceries, N), 40, "displayed carries -60");
  b = addTransaction(b, { date: `${N}-03`, payee: "Store", amount: 50, accountId: f.card, categoryId: f.groceries }).budget;
  // Funding base ignores the -60: 100 assigned funds the 50 purchase fully.
  near(available(b, f.pay, N), 40 + 50, "payment");
});

test("funding ignores a negative balance from earlier months, not just last month", () => {
  const f = fixture();
  let b = buy(f.b, f, 50); // Nov: unfunded, groceries -50
  near(avail(b, f.pay), 0);
  const D = "2026-12";
  const J = "2027-01";
  b = setAssigned(b, D, f.groceries, 100);
  b = setAssigned(b, J, f.groceries, 0);
  b = addTransaction(b, { date: `${J}-04`, payee: "Store", amount: 100, accountId: f.card, categoryId: f.groceries }).budget;
  near(available(b, f.groceries, J), -50, "displayed still carries the old negative");
  near(available(b, f.pay, J), 100, "funded from December's money");
});

test("on one day, purchases come before the payment regardless of ledger order", () => {
  const f = fixture();
  let b = setAssigned(f.b, M, f.groceries, 120);
  b = buy(b, f, 100);
  b = addTransaction(b, { date: `${M}-10`, amount: 120, accountId: f.chk, categoryId: f.pay }).budget;
  b = addTransaction(b, { date: `${M}-10`, payee: "Store", amount: 20, accountId: f.card, categoryId: f.groceries }).budget;
  near(accountBalances(b)[f.card], 0);
  near(avail(b, f.pay), 0, "the 20 purchase is debt, not card credit");
});
