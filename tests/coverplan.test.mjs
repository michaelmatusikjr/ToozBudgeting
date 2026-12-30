import { test } from "node:test";
import assert from "node:assert/strict";
import { coverMoves, coverSplit, overspent, shortages } from "../js/guided/coverplan.js";
import { comingBills } from "../js/bills.js";
import { transferMoney, undoMove } from "../js/mutate.js";
import { available } from "../js/calc.js";

const cat = (id) => ({ id, name: id, groupId: "g", rollover: "rollover" });
const spend = (id, categoryId, amount, date) => ({ id, type: "expense", accountId: "a", categoryId, amount, date });
const budget = {
  accounts: [{ id: "a", type: "checking", openingBalance: 0 }],
  creditCards: [],
  categories: [cat("rent"), cat("gas"), cat("fun")],
  categoryGroups: [{ id: "g", name: "G" }],
  transactions: [
    { id: "i", type: "income", accountId: "a", categoryId: "rta", amount: 5000, date: "2026-11-01" },
    spend("s1", "rent", 1, "2026-11-05"), spend("s2", "rent", 30, "2026-12-05"), spend("s3", "gas", 12.5, "2026-12-06"),
  ],
  monthlyBudgets: { "2026-12": { fun: 100 } },
};
const today = "2026-12";

test("each overspent category is listed once with all it takes to cover it", () => {
  assert.deepEqual(overspent(budget, today).map((o) => [o.id, o.need]).sort(), [["gas", 12.5], ["rent", 31]]);
  assert.deepEqual(coverSplit(budget, "rent", 11, today), [{ month: "2026-11", n: 1 }, { month: "2026-12", n: 10 }]);
});

test("covering from two sources leaves nothing overspent and undoes exactly", () => {
  const moves = coverMoves(overspent(budget, today).map((o) => ({ ...o, n: o.need })), [{ id: "fun", month: today, n: 40 }, { id: null, month: today, n: 3.5 }]);
  const after = transferMoney(budget, today, moves, "cover");
  assert.deepEqual(overspent(after, today), []);
  assert.equal(available(after, "fun", today), 60);
  const back = undoMove(after, after.moneyMoveLog.at(-1).id);
  assert.equal(available(back, "rent", today), -31);
  assert.equal(available(back, "fun", today), 100);
});

test("short bills are listed with the tapped one first, and covering them makes them covered", () => {
  const now = new Date();
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const soon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3);
  const month = key(soon).slice(0, 7);
  const ago = (n) => key(new Date(soon.getFullYear(), soon.getMonth() - n, Math.min(soon.getDate(), 28)));
  const pay = (payee, categoryId, amount) => [1, 2, 3, 4].map((n) => ({ ...spend(`${payee}${n}`, categoryId, amount, ago(n)), payee }));
  const b = { ...budget, categories: [cat("power"), cat("web"), cat("fun")].map((c) => ({ ...c, rollover: "return" })), monthlyBudgets: { ...Object.fromEntries([1, 2, 3, 4].map((n) => [ago(n).slice(0, 7), { power: 100, web: 50.5 }])), [month]: { power: 60, web: 10, fun: 5 } },
    transactions: [{ id: "i", type: "income", accountId: "a", categoryId: "rta", amount: 9000, date: ago(5) }, ...pay("City Power", "power", 100), ...pay("Web Co", "web", 50.5)] };
  const at = key(now).slice(0, 7);
  const first = comingBills(b).short.find((x) => x.payee === "Web Co").key;
  const list = shortages(b, { what: "bills", first }, at);
  assert.deepEqual(list.map((x) => [x.bill.payee, x.id, x.need]), [["Web Co", "web", 40.5], ["City Power", "power", 40]]);
  const after = transferMoney(b, at, coverMoves(list.map((x) => ({ ...x, n: x.need })), [{ id: null, month: at, n: 80.5 }]));
  assert.deepEqual(comingBills(after).short, []);
  const some = transferMoney(b, at, coverMoves(list.map((x, i) => ({ ...x, n: i ? 9.5 : 40.5 })), [{ id: null, month: at, n: 50 }]));
  assert.deepEqual(comingBills(some).short.map((x) => [x.payee, x.short]), [["City Power", 30.5]]);
});
