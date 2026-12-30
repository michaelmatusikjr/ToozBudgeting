import { test } from "node:test";
import assert from "node:assert/strict";
import { freshBudgetShell, addAccount, addCreditCard, addCategory, addTransaction, normalizeBudget, setAssigned, setTxCategory, transferMoney } from "../js/mutate.js";
import { ccMismatches } from "../js/calc.js";
import { monthKey, todayKey, RTA } from "../js/util.js";
import { reviewItems } from "../js/guided/reviewitems.js";
import { coverMoves, overspent } from "../js/guided/coverplan.js";
import { addAsk, OVER } from "../js/asks.js";

const M = monthKey();
/** Gas is 40 over on the card and Food 10 over from checking; two purchases wait for a category. */
function fixture() {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 0 });
  b = addCreditCard(b, { name: "Visa", balance: 0 });
  b = { ...b, categoryGroups: [...b.categoryGroups, { id: "g1", name: "Everyday" }] };
  for (const name of ["Food", "Gas", "Fun"]) b = addCategory(b, { name, groupId: "g1" }).budget;
  const id = (name) => b.categories.find((c) => c.name === name).id;
  const f = { bank: b.accounts[0].id, card: b.creditCards[0].id, food: id("Food"), gas: id("Gas"), fun: id("Fun"), pay: b.categories.find((c) => c.creditCardId).id };
  const buy = (payee, amount, accountId, categoryId) => { b = addTransaction(b, { date: `${M}-01`, payee, amount, accountId, categoryId }).budget; };
  buy("Pay", 1000, f.bank, RTA);
  b = setAssigned(b, M, f.fun, 20);
  buy("Shell", 40, f.card, f.gas);
  buy("Kroger", 10, f.bank, f.food);
  const wait = (id, amount) => ({ id, type: "expense", date: todayKey(), payee: id, amount, accountId: f.card, categoryId: f.fun, categoryConfirmed: false });
  return { ...f, b: { ...b, transactions: [...b.transactions, wait("w1", 15), wait("w2", 25)] } };
}
const keys = (b, focus, me) => reviewItems(b, focus, me).map((i) => i.key);
const order = (b, focus, me) => keys(b, focus, me).filter((k) => /^(tx|cc|over$)/.test(k));

test("transactions come first and all overspending is the one last card", () => {
  const f = fixture();
  assert.equal(keys(f.b).at(-1), OVER);
  assert.deepEqual(order(f.b), ["tx:w1", "tx:w2", OVER]);
  assert.equal(reviewItems(f.b).at(-1).over.length, 2);
});
test("approving the last transactions can add to the overspending, still on the one last card", () => {
  const f = fixture();
  let b = setTxCategory(f.b, "w1", f.fun);
  assert.deepEqual(order(b), ["tx:w2", OVER]);
  b = setTxCategory(b, "w2", f.fun);
  assert.deepEqual(order(b), [OVER]);
  assert.deepEqual(reviewItems(b).at(-1).over.map((o) => o.need).sort(), [10, 20, 40]);
});
test("a tapped notice or an ask about overspending waits for the transactions, too", () => {
  const f = fixture();
  assert.deepEqual(order(f.b, `over:${M}:`), ["tx:w1", "tx:w2", OVER]);
  assert.deepEqual(order(f.b, "tx:w2"), ["tx:w2", "tx:w1", OVER]);
  const asked = addAsk(f.b, { key: OVER, from: "u2", fromName: "Sam", to: "u1", toName: "Alex", title: "Over" });
  assert.deepEqual(order(asked, OVER, "u1"), ["tx:w1", "tx:w2", OVER]);
});
test("a card payment short only from overspending has no card of its own; one short for another reason says just that part", () => {
  const f = fixture();
  assert.equal(ccMismatches(f.b, M)[0].short, 40);
  assert.ok(!keys(f.b).includes(`cc:${f.card}`));
  const more = setAssigned(f.b, M, f.pay, -5);
  assert.deepEqual(order(more), ["tx:w1", "tx:w2", `cc:${f.card}`, OVER]);
  const { alert } = reviewItems(more).find((i) => i.key === `cc:${f.card}`);
  assert.equal(alert.need, 5);
  assert.match(alert.title, /\$5\.00 short/);
  assert.match(alert.body, /\$40\.00 more is set aside once you cover/);
  const asked = addAsk(f.b, { key: `cc:${f.card}`, from: "u1", fromName: "Alex", to: "u2", toName: "Sam", title: "Visa" });
  assert.deepEqual(order(asked, undefined, "u1"), ["tx:w1", "tx:w2", `cc:${f.card}`, OVER]);
});
test("covering the overspending really does fill the card payment", () => {
  const f = fixture();
  const over = overspent(f.b, M);
  const moves = coverMoves(f.b, over.map((o) => ({ id: o.id, n: o.need })), [{ id: null, month: M, n: 50 }], M);
  assert.deepEqual(ccMismatches(transferMoney(f.b, M, moves, "cover"), M), []);
});
