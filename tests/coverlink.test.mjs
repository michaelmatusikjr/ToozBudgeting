import { test } from "node:test";
import assert from "node:assert/strict";
import { inOrder, reach, refill, settle, slideTo, snap, total } from "../js/coverlink.js";
import { coverMoves, coverSplit, overspent } from "../js/guided/coverplan.js";
import { transferMoney } from "../js/mutate.js";
import { available } from "../js/calc.js";

const row = (max, n = 0) => ({ n, max });
const ns = (rows) => rows.map((r) => r.n);

test("Mick's example: one source fills $100, then $200, stops at $300, and follows back down", () => {
  const gets = [row(100), row(200)];
  const gives = [row(300)]; // $400 to give, $300 needed
  for (const [to, want] of [[60, [60, 0]], [100, [100, 0]], [101, [100, 1]], [250, [100, 150]], [400, [100, 200]]]) {
    slideTo(gives, gets, 0, to);
    assert.deepEqual(ns(gets), want);
  }
  assert.equal(gives[0].n, 300);
  slideTo(gets, gives, 0, 40);
  assert.deepEqual([ns(gets), ns(gives)], [[40, 200], [240]]);
  slideTo(gives, gets, 0, 260);
  assert.deepEqual(ns(gets), [60, 200], "more money goes to the first with room, from the top");
});

test("less money leaves the last one filled first, and sliding up and back changes nothing", () => {
  const gets = [row(100), row(200)];
  const gives = [row(120), row(300)];
  slideTo(gets, gives, 0, 100);
  slideTo(gets, gives, 1, 150);
  assert.deepEqual(ns(gives), [120, 130]);
  slideTo(gives, gets, 1, 0);
  assert.deepEqual(ns(gets), [100, 20]);
});

test("nothing moves up without a source, and a source stops at what is still uncovered or at what it has", () => {
  const gets = [row(100)];
  slideTo(gets, [], 0, 50);
  assert.equal(gets[0].n, 0);
  const gives = [row(30), row(100)];
  slideTo(gives, gets, 0, 500);
  assert.equal(reach(gives, gets, 1), 70);
  slideTo(gives, gets, 1, 500);
  assert.deepEqual([ns(gets), ns(gives)], [[100], [30, 70]]);
});

test("a changed limit or a removed row brings both sides back together", () => {
  const gets = [row(100, 100), row(200, 50)];
  settle(gets, [row(90, 90)]);
  assert.deepEqual(ns(gets), [90, 0]);
  const gives = [row(300, 200), row(50, 50)];
  settle([row(120, 200)], gives);
  assert.deepEqual(ns(gives), [120, 0]);
});

test("a small amount can still be slid back to nothing", () => {
  assert.equal(snap(0.05, 0.4), 0);
  assert.equal(snap(0.35, 0.4), 0.4);
  assert.equal(snap(99.7, 100.37), 100);
  assert.equal(snap(100.1, 100.37), 100.37);
});

test("random slides: both totals match to the cent at every step and no limit is passed", () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let run = 0; run < 3000; run++) {
    const list = () => Array.from({ length: 1 + rnd(4) }, () => row(rnd(50000) / 100));
    const [a, b] = [list(), list()];
    for (let i = 0; i < 25; i++) {
      const [own, other] = rnd(2) ? [a, b] : [b, a];
      const k = rnd(own.length);
      const cents = rnd(3) ? rnd(60000) / 100 : rnd(600);
      if (rnd(9)) slideTo(own, other, k, cents); else { own[k].max = rnd(50000) / 100; settle(a, b); }
      assert.equal(total(a), total(b));
      for (const r of [...a, ...b]) assert.ok(r.n >= 0 && r.n <= r.max && Math.abs(r.n * 100 - Math.round(r.n * 100)) < 1e-6);
    }
  }
});

test("what the sliders say is what the budget gets, over two months and several categories", () => {
  const today = "2026-12";
  const cat = (id) => ({ id, name: id, groupId: "g", rollover: "rollover" });
  const spend = (id, categoryId, amount, date) => ({ id, type: "expense", accountId: "a", categoryId, amount, date });
  const budget = {
    accounts: [{ id: "a", type: "checking", openingBalance: 0 }], creditCards: [],
    categories: ["rent", "gas", "fun", "pets"].map(cat), categoryGroups: [{ id: "g", name: "G" }],
    transactions: [{ id: "i", type: "income", accountId: "a", categoryId: "rta", amount: 500, date: "2026-11-01" },
      spend("s1", "rent", 10.37, "2026-11-05"), spend("s2", "rent", 30, "2026-12-05"), spend("s3", "gas", 62.5, "2026-12-06")],
    monthlyBudgets: { [today]: { fun: 25.25, pets: 200 } },
  };
  const gets = overspent(budget, today).map((o) => ({ ...o, n: 0, max: o.need }));
  const gives = [{ id: "fun", month: today, n: 0, max: 25.25 }, { id: "pets", month: today, n: 0, max: 102.87 }];
  slideTo(gives, gets, 0, 25.25);
  slideTo(gives, gets, 1, 40);
  const after = transferMoney(budget, today, coverMoves(gets, gives), "cover");
  for (const g of gets) assert.equal(coverSplit(after, g.id, Infinity, today).reduce((n, p) => Math.round((n + p.n) * 100) / 100, 0), Math.round((g.max - g.n) * 100) / 100);
  assert.equal(available(after, "fun", today), 0);
  assert.equal(available(after, "pets", today), 160);
});

test("a new order fills again from the top with the same total, and leaves what isn't in it last", () => {
  const gets = [row(200, 50), row(100, 100)];
  refill(gets);
  assert.deepEqual(ns(gets), [150, 0]);
  assert.deepEqual(inOrder(["a", "b", "c", "d"], ["c", "x", "a"], (x) => x), ["c", "a", "b", "d"]);
  assert.deepEqual(inOrder(["b", "a"], [], (x) => x), ["b", "a"]);
});
