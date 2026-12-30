// The fourth review's flaws (docs/flaw-review-4.md).
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window ||= new Proxy(globalThis, { get: (t, p) => (p === "addEventListener" || p === "removeEventListener" ? () => {} : t[p]) });
globalThis.document ||= { documentElement: { style: { setProperty() {} } }, addEventListener() {}, readyState: "complete", body: {}, createElement: () => ({ style: {}, append() {}, addEventListener() {} }) };
const mem = new Map();
globalThis.localStorage ||= { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.indexedDB ||= { open: () => ({ result: null, addEventListener() {}, set onerror(fn) {}, set onsuccess(fn) {}, set onupgradeneeded(fn) {} }) };

const M = await import("../js/mutate.js");
const C = await import("../js/calc.js");
const { ccPayCat, monthKey, prevMonth, nextMonth, todayKey, addDays } = await import("../js/util.js");
const { importRows } = await import("../js/views/transactions/import.js");
const { cantBePayments, catOptionsForAccount } = await import("../js/views/transactions/fields.js");
const { balanceTicks } = await import("../js/views/accounts/reconcile.js");
const { categorySettings, saveCategory } = await import("../js/views/budget/catsave.js");
const { explode, assemble } = await import("../js/store.js");
const { checkCommit, spenderBack } = await import("../js/spender.js");
const { alertsFor, addAsk } = await import("../js/asks.js");
const { unfinished } = await import("../js/views/gate/wizard.js");

const MK = monthKey(), PM = prevMonth(MK), PPM = prevMonth(PM), NM = nextMonth(MK);
const add = (b, form) => { const r = M.addTransaction(b, { date: `${MK}-01`, payee: "X", ...form }); assert.ok(!r.error, r.error); return r.budget; };
function base() {
  let b = M.normalizeBudget(M.freshBudgetShell("Test", "u1"));
  b = M.addAccount(b, { name: "Checking", balance: 2000 });
  b = M.addCreditCard(b, { name: "Visa", balance: 0 });
  b = { ...b, categoryGroups: [...b.categoryGroups, { id: "g", name: "G" }], transactions: b.transactions.map((t) => ({ ...t, date: `${PPM}-01` })) };
  for (const name of ["Food", "Gas"]) b = M.addCategory(b, { name, groupId: "g" }).budget;
  return { b, chk: b.accounts[0].id, visa: b.creditCards[0].id, cat: (n) => b.categories.find((c) => c.name === n).id };
}
const ctxOf = (b, month = MK) => { const ctx = { month, ui: {}, now: b, budget: () => ctx.now, updateBudget: (fn) => { ctx.now = fn(ctx.now) || ctx.now; } }; return ctx; };
const patch = (b, id, more) => ({ ...b, categories: b.categories.map((c) => (c.id === id ? { ...c, ...more } : c)) });
const save = (ctx, id, more) => { const c = ctx.now.categories.find((x) => x.id === id); assert.equal(saveCategory(ctx, c, { ...categorySettings(c, ctx.month), ...more }), ""); };

test("D1: an import lands on the budget as it is when Import is tapped", () => {
  const { b, chk, cat } = base();
  const ctx = ctxOf(b);
  const st = { accountId: chk, parsedTxs: [{ date: `${MK}-02`, payee: "Kroger", amount: 30, categoryId: cat("Food") }, { date: `${MK}-02`, payee: "Shell", amount: 20, categoryId: "gone" }] };
  ctx.now = add(ctx.now, { accountId: chk, categoryId: cat("Gas"), amount: 200, payee: "Other phone" });
  importRows(ctx, ctx.budget(), st);
  assert.equal(C.accountBalances(ctx.now)[chk], 1750);
  assert.equal(ctx.now.transactions.find((t) => t.payee === "Shell").categoryId || "", "", "a category deleted meanwhile is left empty");
});

const capped = () => {
  const { b, cat } = base();
  let x = patch(b, cat("Food"), { rollover: "max", rolloverMax: 400 });
  for (const m of [PPM, PM, MK]) x = M.setAssigned(x, m, cat("Food"), 300);
  return { b: x, food: cat("Food") };
};
const picture = (b, id) => [PPM, PM, MK].map((m) => [C.available(b, id, m), C.readyToAssign(b, m)]);

test("D2: a saved limit gives the same numbers as before the update", () => {
  const { b, food } = capped();
  assert.deepEqual(picture(b, food).map((x) => x[0]), [300, 600, 700]);
  const old = patch(b, food, { rollover: "rollover", rolloverChanges: [{ month: PM, type: "max" }] });
  assert.deepEqual(picture(old, food).map((x) => x[0]), [300, 600, 700]);
});

for (const [name, more, next] of [["Keep it", { rollover: "rollover" }, 1000], ["Send it back", { rollover: "return" }, 300], ["a lower limit", { rolloverMax: 100 }, 400], ["a higher limit", { rolloverMax: 5000 }, 1000]]) {
  test(`D2: ${name} counts from this month on and leaves the months behind alone`, () => {
    const { b, food } = capped();
    const ctx = ctxOf(b), was = picture(b, food);
    save(ctx, food, more);
    assert.deepEqual(picture(ctx.now, food), was);
    const ahead = M.setAssigned(ctx.now, NM, food, 300);
    assert.equal(C.available(ahead, food, NM), next);
    // Again next month, and back to a limit: still nothing behind moves.
    save(ctx, food, { rollover: "max", rolloverMax: 50 });
    assert.deepEqual(picture(ctx.now, food), was);
    const round = assemble(explode({ budgets: [ctx.now], users: [], setupComplete: true }, new Map())).budgets[0];
    assert.deepEqual(picture(round, food), was);
  });
}

test("D2: renaming while a past month is in view changes no limit", () => {
  const { b, food } = capped();
  const x = patch(b, food, { rollover: "rollover", rolloverChanges: [{ month: MK, type: "max" }] });
  const ctx = ctxOf(x, PM), was = picture(x, food);
  save(ctx, food, { name: "Groceries" });
  assert.deepEqual(picture(ctx.now, food), was);
  assert.equal(C.rolloverLimit(ctx.now.categories.find((c) => c.id === food), MK), 400);
});

test("D2: an older app version saving the category can't undo a limit set here", () => {
  const { b, food } = capped();
  const ctx = ctxOf(b);
  save(ctx, food, { rollover: "rollover" });
  const was = picture(ctx.now, food);
  assert.deepEqual(picture(patch(ctx.now, food, { rolloverMax: 0 }), food), was);
});

test("D3: a card's payment category stays with its card, and goes and comes back with it", () => {
  const { b: start, chk, visa, cat } = base();
  const pay = ccPayCat(start, visa).id;
  assert.equal(M.deleteCategory(start, pay), start);
  assert.equal(M.archiveCategory(start, pay), start);
  let b = add(M.setAssigned(start, MK, cat("Food"), 64), { accountId: visa, categoryId: cat("Food"), amount: 64 });
  const owed = M.archiveAccount(b, visa, true);
  assert.equal(owed.categories.find((c) => c.id === pay).archived, false, "it still holds what the card owes");
  b = add(b, { type: "transfer", accountId: chk, transferAccountId: visa, amount: 64, payee: "Transfer" });
  b = M.setAssigned(b, MK, pay, 10);
  const rta = C.readyToAssign(b, MK), gone = M.archiveAccount(b, visa, true);
  assert.equal(gone.categories.find((c) => c.id === pay).archived, true);
  assert.equal(C.readyToAssign(gone, MK), rta + 10);
  assert.equal(C.moneyCheck(gone), null);
  const back = M.archiveAccount(gone, visa, true);
  const p = back.categories.find((c) => c.id === pay);
  assert.deepEqual([p.archived, p.name], [false, "Visa Payment"]);
});

test("D4: nothing on a card, and no money in, can be filed under a payment category", () => {
  const { b: start, chk, visa, cat } = base();
  let b = add(start, { accountId: visa, categoryId: cat("Food"), amount: 39.54 });
  b = add(b, { accountId: chk, categoryId: cat("Food"), amount: 20 });
  b = add(b, { accountId: chk, categoryId: cat("Food"), amount: 5, isRefund: true });
  const [onCard, spent, refund] = b.transactions.slice(-3).map((t) => t.id), pay = ccPayCat(b, visa).id;
  const lists = (ids) => catOptionsForAccount(b, "", [], cantBePayments(b, ids)).some((o) => o.value === pay);
  assert.deepEqual([lists([onCard]), lists([spent, onCard]), lists([refund]), lists([spent])], [false, false, false, true]);
  assert.equal(M.setTxCategory(b, onCard, pay), b);
  assert.equal(M.setTxCategory(b, refund, pay), b);
  assert.notEqual(M.setTxCategory(b, spent, pay), b);
});

test("D5: ticks set by hand stay when the balance is typed or corrected", () => {
  const rows = [["a", 100], ["b", -40], ["c", -75], ["d", -20]].map(([id, n], i) => ({ id, n, date: `${MK}-0${i + 1}`, cleared: id !== "d" }));
  const effect = (t) => t.n, computed = 1000 - 35;
  const ticks = (real, mine) => { const r = balanceTicks(rows, effect, computed, real, new Map(mine)); return [[...r.ticks].sort().join(""), r.off.join("")]; };
  assert.deepEqual(ticks(985, []), ["abc", ""], "what hasn't cleared already explains it");
  assert.deepEqual(ticks(1060, []), ["ab", "cd"], "otherwise unticked to match, as before");
  assert.deepEqual(ticks(1060, [["c", false]]), ["ab", ""]);
  assert.deepEqual(ticks(1065, [["c", false]]), ["ab", ""], "a typo leaves the ticks alone");
  assert.deepEqual(ticks(965, [["d", true]]), ["abcd", ""]);
  assert.equal(ticks(1040, [["c", true]])[0].includes("c"), true);
});

test("D11 and D16: closing the month in review, and a store added by hand, are kept on save", () => {
  const { b } = base();
  const x = M.addPayee({ ...b, monthCardSeen: MK }, "Corner Shop").budget;
  const round = assemble(explode({ budgets: [x], users: [], setupComplete: true }, new Map())).budgets[0];
  assert.equal(round.monthCardSeen, MK);
  assert.equal(round.payees.find((p) => p.name === "Corner Shop").added, true);
});

test("D12: Keep both holds until the amount, date or account changes", () => {
  const { b: start, chk, visa, cat } = base();
  let b = add(start, { accountId: chk, categoryId: cat("Food"), amount: 12, payee: "Cafe" });
  b = add(b, { accountId: chk, categoryId: cat("Food"), amount: 12, payee: "Cafe" });
  assert.equal(b.pendingDuplicates.length, 1);
  const [one, two] = b.transactions.slice(-2);
  const edit = (x, t, more) => { const r = M.replaceTransaction(x, t.id, { date: t.date, payee: t.payee, amount: t.amount, accountId: t.accountId, categoryId: t.categoryId, note: "", ...more }); assert.ok(!r.error, r.error); return r.budget; };
  assert.equal(edit(b, two, { note: "hi" }).pendingDuplicates.length, 1, "an unanswered question stays");
  b = M.resolveDuplicatePair(b, b.pendingDuplicates[0], "both").budget;
  for (const t of [one, two]) {
    assert.equal(edit(b, t, { note: "hi" }).pendingDuplicates.length, 0);
    assert.equal(edit(b, t, { categoryId: cat("Gas") }).pendingDuplicates.length, 0);
    assert.equal(edit(b, t, { date: addDays(t.date, 1) }).pendingDuplicates.length, 1);
    assert.equal(edit(b, t, { amount: 12.01 }).pendingDuplicates.length, 1);
    assert.equal(edit(edit(b, t, { accountId: visa }), { ...t, accountId: visa }, { accountId: chk }).pendingDuplicates.length, 1);
  }
});

test("D14: setup names the goals and limits that still need an amount or month", () => {
  const c = [{ id: 1, goal: { type: "monthly", target: 0 } }, { id: 2, goal: { type: "monthly", target: 5 } }, { id: 3, rollover: "max", rolloverMax: 0 }, { id: 4, rollover: "max", rolloverMax: 5 }, { id: 5, goal: { type: "date", target: 5, targetDate: "" } }, { id: 6, rollover: "rollover", goal: null }];
  assert.deepEqual(unfinished(c).map((x) => x.id), [1, 3, 5]);
});

test("D15: a Spender's Undo takes back their own purchase and nothing else", () => {
  const { b, chk, cat } = base();
  const state = (x) => ({ activeBudgetId: x.id, budgets: [x] });
  const account = { token: "t", me: { user: { id: "me" }, access: { [b.id]: "spender" } } };
  const theirs = add(b, { accountId: chk, categoryId: cat("Food"), amount: 9, payee: "Theirs" });
  const was = state(theirs);
  const now = checkCommit(account, was, state(add(theirs, { accountId: chk, categoryId: cat("Food"), amount: 30, payee: "Mine" }))).next;
  const back = spenderBack(now, structuredClone(was), "me");
  assert.deepEqual(back.budgets[0].transactions.map((t) => t.id), theirs.transactions.map((t) => t.id));
  assert.ok(checkCommit(account, now, back).next, "the server takes it, too");
  const again = spenderBack(back, structuredClone(now), "me");
  assert.equal(again.budgets[0].transactions.at(-1).payee, "Mine");
  assert.equal(spenderBack(was, structuredClone(state(b)), "me"), null, "someone else's purchase stays");
});

test("D15: a Spender's alerts are what they are asked and their own transactions", () => {
  const { b: start, chk, cat } = base();
  let b = add(start, { accountId: chk, categoryId: cat("Food"), amount: 50 }); // overspent
  b = { ...b, transactions: [...b.transactions, ...["me", "you"].map((who) => ({ id: who, type: "expense", accountId: chk, date: todayKey(), payee: who, amount: 1, categoryId: "", addedBy: who }))] };
  const mayEdit = (t) => t.addedBy === "me";
  assert.deepEqual(alertsFor(b, MK, "me", mayEdit).map((n) => [n.kind, n.items?.length]), [["unconfirmed", 1]]);
  const asked = addAsk(b, { key: "over", from: "you", fromName: "You", to: "me", toName: "Me", title: "Food" });
  assert.deepEqual(alertsFor(asked, MK, "me", mayEdit).map((n) => n.kind), ["ask", "unconfirmed"]);
  assert.ok(alertsFor(b, MK, "you").length > 1);
});
