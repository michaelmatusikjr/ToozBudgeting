import test from "node:test";
import assert from "node:assert/strict";
import { sittings, linesOf, heading } from "../js/guided/actlines.js";

const budget = {
  categories: [{ id: "g", name: "Groceries" }, { id: "f", name: "⛽ Gas" }, { id: "t", name: "Truck" }],
  accounts: [], creditCards: [], payees: [], transactions: [],
};
const at = (m) => new Date(2026, 11, 30, 14, m).getTime();
const ev = (m, person, extra = {}) => ({ at: at(m), person, budgetId: "b", ...extra });

test("a sitting is one person's run with no long pause", () => {
  const runs = sittings([ev(19, "Mick"), ev(17, "Mick"), ev(10, "Mick"), ev(9, "Kelli"), ev(8, "Mick")]);
  assert.deepEqual(runs.map((r) => r.length), [2, 1, 1, 1]);
});

test("a move becomes one line per destination, and money taken back names what it left", () => {
  const move = (entries, type = "move") => ev(1, "Mick", { action: "money-moved", label: "Moved money", after: JSON.stringify({ type, month: "2026-12", entries }) });
  const out = linesOf(budget, move([{ from: "rta", to: "t", amount: 904.7 }, { from: "rta", to: "g", amount: 5 }]));
  assert.deepEqual(out.map((l) => [l.title, l.amount]), [["Truck", "$904.70"], ["Groceries", "$5.00"]]);
  const back = linesOf(budget, move([{ from: "g", to: "rta", amount: 2 }]));
  assert.equal(back[0].title, "Groceries");
  assert.equal(back[0].sub[0].text, "to ");
  assert.equal(heading([ev(1, "Mick")], out), "Mick moved money");
});

test("a changed category reads as old → new", () => {
  const tx = { id: "x", payee: "Walmart", amount: 25.33, date: "2026-12-24", categoryId: "g", type: "expense" };
  const e = ev(1, "Kelli", { targetKind: "transaction", targetId: "x", label: "Edited the transaction Walmart", before: JSON.stringify(tx), after: JSON.stringify({ ...tx, categoryId: "f" }) });
  const [line] = linesOf(budget, e);
  assert.equal(line.kind, "recat");
  assert.deepEqual(line.sub.map((x) => x.name || x.text), ["Groceries", " → ", "⛽ Gas"]);
  assert.equal(line.amount, "$25.33");
  assert.equal(heading([e], [line, line]), "Kelli recategorized 2");
});
