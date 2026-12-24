import { test } from "node:test";
import assert from "node:assert/strict";
import { spendAges, insightSeries, reachDate, extraDays, bufferProgress } from "../js/insights.js";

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
  const s = insightSeries(budget(), "2026-12-15", 3);
  assert.equal(s.length, 3);
  assert.equal(s[2].month, "2026-12");
  const last = s[2];
  // 3000 - 300 cash; the 500 transfer is ignored by spending but not by the balance (it left the account)
  assert.equal(Math.round(last.buffer), Math.round((3000 - 100 - 200 - 500) / (300 / 90)));
  assert.equal(insightSeries({ accounts: [{ id: "c", balance: 50 }], transactions: [] }, "2026-12-15", 1)[0].buffer, null);
});

test("the reach date and what a smaller month would add", () => {
  const p = { date: "2026-12-24", balance: 3000, perDay: 100, buffer: 30 };
  assert.equal(reachDate(p), "2027-01-23");
  assert.equal(reachDate({ ...p, buffer: null }), null);
  assert.equal(extraDays(p, 304.1667), 3);
  assert.equal(extraDays(p, 4000), null);
});

test("buffer progress: next goal step and the change since last month", () => {
  assert.deepEqual(bufferProgress({ buffer: 19.9 }, { buffer: 23.4 }), { days: 23, goal: 30, last: 19, change: 4 });
  assert.equal(bufferProgress(undefined, { buffer: 30 }).goal, 60);
  assert.equal(bufferProgress({ buffer: null }, { buffer: 95 }).change, null);
  assert.equal(bufferProgress({ buffer: 95 }, { buffer: 95 }).goal, 120);
  assert.equal(bufferProgress({ buffer: 5 }, { buffer: null }), null);
});
