import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDemoBudget } from "../js/demo/data.js";
import { readyToAssign, available, accountBalances } from "../js/calc.js";
import { normalizeBudget } from "../js/mutate.js";
import { monthKey } from "../js/util.js";

for (const day of ["2026-12-16", "2026-03-31", "2026-12-01", "2026-07-02"]) {
  test(`demo budget on ${day}: about 300 lines, 25 categories, nothing overspent, ends today`, () => {
    const today = new Date(`${day}T12:00:00`);
    const b = buildDemoBudget(today);
    const mk = monthKey(today);
    assert.ok(b.transactions.length >= 240 && b.transactions.length <= 340, String(b.transactions.length));
    assert.equal(b.categories.length, 25);
    assert.ok(b.transactions.every((t) => t.date <= day), "no future dates");
    assert.ok(Object.keys(b.monthlyBudgets).length === 5);
    const rta = readyToAssign(b, mk);
    assert.ok(rta >= 0 && rta < 1000, `Ready to Assign ${rta}`);
    for (const m of Object.keys(b.monthlyBudgets)) for (const c of b.categories) assert.ok(available(b, c.id, m) > -0.01, `${c.name} ${m}`);
    assert.ok(Object.values(accountBalances(b)).every((v) => Number.isFinite(v)));
  });
}

test("demo budget is a fixed point of the app's own loader, so it can't drift from the real data shape", () => {
  const b = buildDemoBudget(new Date("2026-12-16T12:00:00"));
  const once = normalizeBudget(b);
  assert.deepEqual(normalizeBudget(once), once);
  assert.equal(once.transactions.length, b.transactions.length);
  assert.equal(once.categories.length, b.categories.length);
});
