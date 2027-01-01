import { test } from "node:test";
import assert from "node:assert/strict";
import { spendAges, insightSeries, reachDate, bufferSteps, bufferProgress, largeSpends, leftOutSpends, outAmount, enoughHistory, paceDate, bufferAt, bufferSeries } from "../js/insights.js";
import { setBufferChoice, setAlwaysCounted, replaceTransaction } from "../js/mutate.js";

const budget = () => ({
  accounts: [{ id: "chk", balance: 0 }, { id: "old", balance: 0, archived: true }],
  creditCards: [{ id: "visa", balance: 0 }],
  transactions: [
    { id: "1", accountId: "chk", type: "income", amount: 3000, date: "2026-11-01" },
    { id: "2", accountId: "chk", type: "expense", amount: 100, date: "2026-11-11" },
    { id: "3", accountId: "chk", type: "expense", amount: 200, date: "2026-11-21" },
    { id: "4", accountId: "chk", type: "transfer", amount: -500, date: "2026-11-22" },
  ],
});

test("money is spent oldest first: the age is how long the dollars sat", () => {
  const ages = spendAges(budget());
  assert.deepEqual(ages.map((a) => Math.round(a.age)), [10, 20]);
});

test("a spend that uses two deposits averages their ages by amount", () => {
  const b = { accounts: [{ id: "c", balance: 0 }], transactions: [
    { id: "a", accountId: "c", type: "income", amount: 100, date: "2026-01-01" },
    { id: "b", accountId: "c", type: "income", amount: 100, date: "2026-01-11" },
    { id: "s", accountId: "c", type: "expense", amount: 200, date: "2026-01-21" },
  ] };
  assert.equal(Math.round(spendAges(b)[0].age), 15);
});

test("days of buffer is cash over the daily spend of the last 90 days; no spending means no figure", () => {
  const b = budget();
  b.transactions.push({ id: "0", accountId: "gone", type: "expense", amount: 1, date: "2026-09-01" });
  const s = insightSeries(b, "2026-12-15", 3);
  assert.equal(s.length, 3);
  assert.equal(s[2].month, "2026-12");
  const last = s[2];
  // 3000 - 300 cash; the 500 transfer is ignored by spending but not by the balance (it left the account)
  assert.equal(Math.round(last.buffer), Math.round((3000 - 100 - 200 - 500) / (300 / 90)));
  assert.equal(insightSeries({ accounts: [{ id: "c", balance: 50 }], transactions: [] }, "2026-12-15", 1)[0].buffer, null);
});

test("the reach date", () => {
  const p = { date: "2026-12-24", balance: 3000, perDay: 100, buffer: 30 };
  assert.equal(reachDate(p), "2027-01-23");
  assert.equal(reachDate({ ...p, buffer: null }), null);
});

test("buffer progress: next goal, the dollars to reach it and the monthly cut", () => {
  const at = (days, perDay = 10) => ({ buffer: days, balance: days * perDay, perDay });
  assert.deepEqual(bufferProgress(at(88)), { days: 88, goal: 90, need: 20, less: 7 });
  assert.equal(bufferProgress(at(95)).goal, 120);
  assert.equal(bufferProgress(at(7, 0.1)).goal, 14);
  assert.equal(bufferProgress({ buffer: null }), null);
  // Adding the amount really gets there, with awkward cents and with an overdrawn balance.
  for (const [balance, perDay] of [[1234.56, 41.152], [0.1, 0.7 / 3], [-250, 12.34]]) {
    const p = bufferProgress({ buffer: Math.max(0, balance) / perDay, balance, perDay });
    assert.ok(Math.floor((balance + p.need) / perDay) >= p.goal);
    assert.ok(Math.floor((balance + p.need - 2) / perDay) < p.goal);
    if (balance <= 0) assert.equal(p.less, null);
    else assert.ok(Math.floor(balance / (perDay - p.less / (365 / 12))) >= p.goal);
  }
});

test("one more day, week and month: the dollars at today's spending, spread so the cut stays small", () => {
  const steps = bufferSteps({ buffer: 30.5, balance: 3050, perDay: 100 });
  assert.deepEqual(steps.map((x) => [x.more, x.need, x.months, x.less]), [[1, 50, 1, 50], [7, 650, 3, 217], [30, 2950, 10, 295]]);
  assert.deepEqual(bufferSteps({ buffer: null }), []);
});

test("a large purchase left out drops from the daily spend, not from the balance", () => {
  const tx = (id, amount, date) => ({ id, accountId: "c", type: "expense", amount, date });
  const b = { accounts: [{ id: "c", balance: 5000 }], transactions: [tx("big", 900, "2026-12-01"), tx("small", 90, "2026-12-02"), tx("old", 900, "2026-08-01"), tx("edge", 300, "2026-12-03")] };
  assert.deepEqual(largeSpends(b, "2026-12-15").map((t) => t.id), ["big"]);
  const at = (budget) => bufferAt(budget, "2026-12-15");
  const out = setBufferChoice(b, "big", "out");
  assert.equal(at(out).balance, at(b).balance);
  assert.equal(at(b).perDay, 1290 / 90);
  assert.equal(at(out).perDay, 390 / 90);
  assert.equal(at(setBufferChoice(out, "big", "in")).perDay, at(b).perDay);
  // Answered ones leave the list; left-out ones are listed whatever their age.
  assert.deepEqual(largeSpends(out, "2026-12-15"), []);
  assert.deepEqual(leftOutSpends(setBufferChoice(out, "old", "out")).map((t) => t.id), ["big", "old"]);
  // Edited down to a small one, it counts again.
  assert.equal(outAmount(out, { ...out.transactions[0], amount: 200 }), 0);
});

test("editing a transaction keeps its buffer choice", () => {
  const start = { accounts: [{ id: "c", balance: 0 }], creditCards: [], categories: [], transactions: [{ id: "x", accountId: "c", type: "expense", amount: 500, date: "2026-12-01", payee: "Sofa" }] };
  const res = replaceTransaction(setBufferChoice(start, "x", "out"), "x", { accountId: "c", type: "expense", amount: 600, date: "2026-12-01", payee: "Sofa" });
  assert.equal(res.error, undefined);
  assert.equal(res.budget.transactions.find((t) => t.id === "x").buffer, "out");
});

test("an always-counted category is never listed or left out, and only its part of a split", () => {
  const split = { id: "s", accountId: "c", type: "expense", amount: 500, date: "2026-12-01", buffer: "out", splits: [{ categoryId: "rent", amount: 400 }, { categoryId: "fun", amount: 100 }] };
  const rent = { id: "r", accountId: "c", type: "expense", amount: 900, date: "2026-12-02", categoryId: "rent" };
  const b = { accounts: [{ id: "c", balance: 5000 }], categories: [{ id: "rent" }, { id: "fun" }], transactions: [rent, split] };
  const always = setAlwaysCounted(setBufferChoice(b, "r", "out"), "rent", true);
  assert.equal(outAmount(always, always.transactions[0]), 0);
  assert.equal(outAmount(always, always.transactions[1]), 100);
  assert.deepEqual(largeSpends(setAlwaysCounted(b, "rent", true), "2026-12-15"), []);
  // Unmarking brings the earlier choice back.
  assert.equal(outAmount(setAlwaysCounted(always, "rent", false), always.transactions[0]), 900);
});

test("no trend until the first spend is 90 days old; a starting balance doesn't count", () => {
  const b = { accounts: [{ id: "c", balance: 1000 }], transactions: [
    { id: "0", accountId: "c", type: "expense", subtype: "starting_balance", amount: 50, date: "2026-01-01" },
    { id: "1", accountId: "c", type: "expense", amount: 90, date: "2026-09-16" },
    { id: "2", accountId: "c", type: "expense", amount: 90, date: "2026-12-01" },
  ] };
  assert.equal(enoughHistory(b, "2026-12-14"), false);
  assert.equal(enoughHistory(b, "2026-12-15"), true);
  const early = insightSeries(b, "2026-12-14", 1)[0];
  assert.deepEqual([early.buffer, early.age], [null, null]);
  assert.notEqual(bufferAt(b, "2026-12-15").buffer, null);
});

test("the pace date counts what cash grew in 90 days, never a new account's opening balance", () => {
  const tx = (id, type, amount, date, o) => ({ id, accountId: "c", type, amount, date, ...o });
  const b = { accounts: [{ id: "c", balance: 0 }, { id: "new", balance: 0 }], creditCards: [{ id: "v" }], transactions: [
    tx("old", "income", 5000, "2026-01-01"), tx("pay", "income", 1200, "2026-11-01"), tx("food", "expense", 300, "2026-11-02"),
    tx("card", "expense", 70, "2026-11-03", { accountId: "v" }), tx("open", "income", 9000, "2026-12-01", { accountId: "new", subtype: "starting_balance" }),
  ] };
  assert.equal(paceDate(b, 300, "2026-12-29"), "2027-01-28"); // 900 in 90 days is 10 a day
  assert.equal(paceDate(b, 1e6, "2026-12-29"), null); // not within ten years
  b.transactions.push(tx("roof", "expense", 900, "2026-12-02"));
  assert.equal(paceDate(b, 300, "2026-12-29"), null);
});

test("buffer is measured as of 1 a.m.: that day's spending waits until the next day", () => {
  const tx = (id, amount, date, type = "expense") => ({ id, accountId: "c", type, amount, date });
  const b = { accounts: [{ id: "c", balance: 0 }], transactions: [tx("pay", 1000, "2026-08-01", "income"), tx("a", 90, "2026-09-02"), tx("b", 90, "2026-12-01"), tx("today", 500, "2026-12-15")] };
  assert.equal(bufferAt(b, "2026-12-15").balance, 820);
  assert.equal(bufferAt(b, "2026-12-16").balance, 320);
  const days = bufferSeries(b, "day", "2026-12-15");
  assert.deepEqual([days.length, days[0].date, days.at(-1).date], [30, "2026-11-16", "2026-12-15"]);
  assert.equal(days.at(-1).buffer, Math.floor(bufferAt(b, "2026-12-15").buffer));
  // 2026-12-15 is a Tuesday; weeks are measured on Sundays, months on the 1st.
  const weeks = bufferSeries(b, "week", "2026-12-15");
  assert.deepEqual([weeks.length, weeks.at(-2).date, weeks.at(-1).date], [52, "2026-12-06", "2026-12-13"]);
  const months = bufferSeries(b, "month", "2026-12-15");
  assert.deepEqual([months.length, months[0].date, months.at(-1).date], [12, "2026-01-01", "2026-12-01"]);
  assert.equal(months.at(-1).buffer, Math.floor(bufferAt(b, "2026-12-01").buffer));
  assert.equal(months[0].buffer, null);
});
