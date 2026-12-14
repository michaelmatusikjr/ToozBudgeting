import { test } from "node:test";
import assert from "node:assert/strict";
import { overrunCategories, overrunWindow, applyOverrun } from "../js/overrun.js";
import { collectReminders } from "../js/notify.js";

const TODAY = "2026-12";

function budget(cats, assign, spend) {
  const transactions = [];
  let n = 0;
  for (const [mk, byCat] of Object.entries(spend)) {
    for (const [catId, amt] of Object.entries(byCat)) {
      transactions.push({ id: `t${n++}`, type: "expense", accountId: "chk", categoryId: catId, amount: amt, date: `${mk}-10`, payee: "Store" });
    }
  }
  transactions.push({ id: "inc", type: "income", accountId: "chk", amount: 5000, date: "2026-08-01", payee: "Job" });
  return {
    accounts: [{ id: "chk", name: "Checking", lastReconciled: "2026-12-01" }],
    creditCards: [], payees: [], rejectedMerges: [], mergeExcludeWords: ["TST*"], pendingDuplicates: [],
    categories: cats, transactions, monthlyBudgets: assign, inflows: {},
  };
}

const assign = (amt) => ({ "2026-09": { g: amt }, "2026-10": { g: amt }, "2026-11": { g: amt } });

test("the window is the last three full months, not the month in progress", () => {
  assert.deepEqual(overrunWindow(TODAY), ["2026-09", "2026-10", "2026-11"]);
  assert.deepEqual(overrunWindow("2026-02"), ["2025-11", "2025-12", "2026-01"]);
});

test("a category over in all three months gets an alert with its average, rounded up to the dollar", () => {
  const b = budget([{ id: "g", name: "Groceries" }], assign(400), { "2026-09": { g: 450 }, "2026-10": { g: 500.4 }, "2026-11": { g: 420 } });
  const [o] = overrunCategories(b, TODAY);
  assert.equal(o.cat.id, "g");
  assert.equal(o.avg, 456.8);
  assert.equal(o.suggested, 457);
  assert.equal(o.current, 0);
  assert.equal(o.last, "2026-11");
});

test("one month at or under the assigned amount means no alert", () => {
  const b = budget([{ id: "g", name: "Groceries" }], assign(400), { "2026-09": { g: 450 }, "2026-10": { g: 400 }, "2026-11": { g: 420 } });
  assert.equal(overrunCategories(b, TODAY).length, 0);
});

test("savings and date targets and card payment categories are skipped", () => {
  for (const cat of [
    { id: "g", name: "Trip", goal: { type: "savings", target: 1000 } },
    { id: "g", name: "Trip", goal: { type: "date", target: 1000, targetDate: "2027-06" } },
    { id: "g", name: "Visa", creditCardId: "visa" },
    { id: "g", name: "Old", archived: true },
  ]) {
    const b = budget([cat], assign(10), { "2026-09": { g: 50 }, "2026-10": { g: 50 }, "2026-11": { g: 50 } });
    assert.equal(overrunCategories(b, TODAY).length, 0, cat.name);
  }
});

test("a monthly target already at the average means the gap was assigning, so no alert", () => {
  const cats = [{ id: "g", name: "Groceries", goal: { type: "monthly", target: 500 } }];
  const b = budget(cats, assign(400), { "2026-09": { g: 450 }, "2026-10": { g: 480 }, "2026-11": { g: 420 } });
  assert.equal(overrunCategories(b, TODAY).length, 0);
  cats[0].goal.target = 300;
  assert.equal(overrunCategories(b, TODAY)[0].current, 300);
});

test("Not now hides it until another month closes; Raise sets a monthly target and hides it too", () => {
  const cat = { id: "g", name: "Groceries", goal: { type: "monthly", target: 300 } };
  const b = budget([cat], assign(400), { "2026-09": { g: 450 }, "2026-10": { g: 480 }, "2026-11": { g: 420 } });
  const snoozed = applyOverrun(cat, "2026-11");
  assert.deepEqual(snoozed.goal, cat.goal);
  assert.equal(overrunCategories({ ...b, categories: [snoozed] }, TODAY).length, 0);
  b.monthlyBudgets["2026-12"] = { g: 400 };
  b.transactions.push({ id: "dec", type: "expense", accountId: "chk", categoryId: "g", amount: 470, date: "2026-12-10", payee: "Store" });
  assert.equal(overrunCategories({ ...b, categories: [snoozed] }, "2027-01").length, 1);
  const raised = applyOverrun({ id: "n", name: "Gas" }, "2026-11", 150);
  assert.deepEqual(raised.goal, { type: "monthly", target: 150 });
  assert.equal(raised.overrunSnooze, "2026-11");
});

test("too little history means no alert", () => {
  const b = budget([{ id: "g", name: "Groceries" }], { "2026-11": { g: 10 } }, { "2026-11": { g: 50 } });
  b.transactions = b.transactions.filter((t) => t.id !== "inc");
  assert.equal(overrunCategories(b, TODAY).length, 0);
});

test("the bell alert names the category and pops up once per month", () => {
  const b = budget([{ id: "g", name: "Groceries" }], assign(400), { "2026-09": { g: 450 }, "2026-10": { g: 500 }, "2026-11": { g: 420 } });
  const realNow = Date.now;
  const fixed = new Date(2026, 11, 14, 12).getTime();
  Date.now = () => fixed;
  const RealDate = globalThis.Date;
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
  try {
    const n = collectReminders(b, TODAY).find((r) => r.kind === "overrun");
    assert.ok(n);
    assert.equal(n.id, "overrun:g:2026-11");
    assert.equal(n.title, "Groceries ran over 3 months in a row");
    assert.match(n.body, /September, October and November, \$456\.67 a month on average\. Set a target of \$457\.00 a month\?/);
    assert.equal(n.once, true);
    assert.equal(n.url, "./#overrun/g");
  } finally { globalThis.Date = RealDate; Date.now = realNow; }
});

test("Keep target stays quiet until three new months, all after the choice, run over", () => {
  const cat = { id: "g", name: "Groceries", goal: { type: "monthly", target: 300 } };
  const b = budget([cat], assign(400), { "2026-09": { g: 450 }, "2026-10": { g: 480 }, "2026-11": { g: 420 } });
  const kept = applyOverrun(cat, "2026-11", "keep");
  assert.deepEqual(kept.goal, cat.goal);
  assert.equal(kept.overrunKeep, "2026-11");
  const over = (mk) => {
    b.monthlyBudgets[mk] = { g: 400 };
    b.transactions.push({ id: `x${mk}`, type: "expense", accountId: "chk", categoryId: "g", amount: 470, date: `${mk}-10`, payee: "Store" });
  };
  const withKept = () => ({ ...b, categories: [kept] });
  over("2026-12");
  assert.equal(overrunCategories(withKept(), "2027-01").length, 0, "Not now would ask again here; Keep doesn't");
  over("2027-01");
  assert.equal(overrunCategories(withKept(), "2027-02").length, 0);
  over("2027-02");
  assert.equal(overrunCategories(withKept(), "2027-03").length, 1);
});
