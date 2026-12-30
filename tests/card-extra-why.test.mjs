import { test } from "node:test";
import assert from "node:assert/strict";
import { accountBalances, available, cardAside } from "../js/calc.js";
import { extraAlert, extraReasons, makePayment } from "../js/cardextra.js";
import { alertSummary, collectReminders } from "../js/notify.js";
import { transferMoney } from "../js/mutate.js";
import { monthKey, prevMonth, RTA } from "../js/util.js";

const M = monthKey(), P = prevMonth(M);
const cash = (amount, x = {}) => ({ amount: -amount, categoryId: RTA, isRefund: true, ...x });
const make = (list = [], { assigned = 0, pairs } = {}) => ({
  accounts: [{ id: "a", name: "Checking", balance: 9000 }], creditCards: [{ id: "v", name: "Visa", balance: 0 }, { id: "w", name: "Amex", balance: 0 }],
  categories: [{ id: "p", creditCardId: "v", rollover: "rollover" }, { id: "q", creditCardId: "w", rollover: "rollover" }, { id: "f", name: "Food", rollover: "rollover" }],
  monthlyBudgets: { [P]: { p: 400, f: 900 }, [M]: { p: assigned } }, pendingDuplicates: pairs,
  transactions: [{ id: "s", accountId: "v", type: "expense", date: `${P}-01`, amount: 400, subtype: "starting_balance" },
    ...list.map((t, i) => ({ id: `t${i}`, accountId: "v", type: "expense", date: `${M}-05`, ...t }))],
});
const alertOf = (b) => { const [r] = extraReasons(b); return r ? extraAlert(b, r) : null; };
const kinds = (b) => (extraReasons(b)[0]?.causes || []).map((c) => [c.kind, c.amount]);

test("one cause is named with its own amount", () => {
  assert.deepEqual(kinds(make([cash(75)])), [["cash", 75]]);
  assert.deepEqual(kinds(make([{ type: "adjustment", amount: -25 }])), [["correction", 25]]);
  assert.deepEqual(kinds(make([{ type: "transfer", amount: -100, transferAccountId: "w" }, { type: "transfer", amount: 100, accountId: "w", transferAccountId: "v" }])), [["transfer", 100]]);
  assert.deepEqual(kinds(make([], { assigned: 60 })), [["assigned", 60]]);
  assert.match(alertOf(make([cash(75)])).body, /^\$75\.00 of cash back came in on /);
  assert.equal(alertOf(make([cash(75)])).title, "Visa has $75.00 extra");
});

test("two causes are listed and add up to the extra", () => {
  const a = alertOf(make([cash(45)], { assigned: 30 }));
  assert.equal(a.lead, "Two things made it:");
  assert.deepEqual(a.rows.map((r) => r[1]), ["$45.00", "$30.00"]);
});

test("it stays quiet while a line on the card needs a category, and with nothing extra", () => {
  assert.equal(alertOf(make([cash(75), { amount: 12 }])), null);
  assert.equal(alertOf(make([cash(75), { amount: 12, categoryId: "f", categoryConfirmed: false }])), null);
  assert.equal(alertOf(make([cash(75), { amount: 12, categoryId: "f" }])).title, "Visa has $75.00 extra");
  assert.equal(alertOf(make([{ amount: 12, categoryId: "f" }, { amount: 12, categoryId: "f" }])), null, "a purchase in twice makes no extra");
});

test("extra that was already moved out isn't blamed again", () => {
  const b = make([cash(25, { date: `${P}-10` })]);
  const moved = transferMoney(b, M, [{ from: "p", fromMonth: M, to: null, toMonth: M, amount: 25 }]);
  assert.equal(alertOf(moved), null);
  assert.deepEqual(kinds({ ...moved, transactions: [...moved.transactions, { id: "n", accountId: "v", type: "expense", date: `${M}-20`, ...cash(9) }] }), [["cash", 9]]);
});

test("a payment marked as cash back becomes one card payment, and no balance changes", () => {
  const b = make([cash(300, { payee: "Payment Thank You" }), { accountId: "a", amount: 300, categoryId: "f", date: `${M}-04` }]);
  const a = alertOf(b);
  assert.equal(a.kind, "extrafix");
  const after = makePayment(b, ...a.pays);
  assert.equal(cardAside(after, "v").extra, 0);
  assert.equal(available(after, "f", M) - available(b, "f", M), 300, "the spending goes back to its category");
  assert.deepEqual(accountBalances(after), accountBalances(b));
  assert.equal(alertOf(after), null);
  assert.equal(makePayment(after, ...a.pays), after);
  assert.equal(alertOf(make([cash(25), { accountId: "a", amount: 25, categoryId: "f", payee: "Shell" }])).kind, "extra", "the same amount alone isn't a payment");
});

test("cash back in twice asks once, and keeping both ends it", () => {
  const list = [cash(75), cash(75, { date: `${M}-06` })];
  const got = collectReminders(make(list, { pairs: [{ newTxId: "t1", existingTxId: "t0" }] }), M).filter((n) => n.kind === "fuzzy" || n.kind.startsWith("extra"));
  assert.deepEqual(got.map((n) => [n.kind, n.action.label]), [["extrafix", "Review duplicates"]]);
  assert.equal(alertOf(make(list)).kind, "extra");
});

test("plain extra can wait; a wrong entry is counted as fix now", () => {
  const plain = alertSummary(collectReminders(make([cash(75)]), M));
  assert.ok(!plain.fix.some((n) => n.kind === "extra"));
  assert.ok(collectReminders(make([cash(75)]), M).find((n) => n.kind === "extra").panelOnly);
});
