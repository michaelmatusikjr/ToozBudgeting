import { test } from "node:test";
import assert from "node:assert/strict";
import { freshBudgetShell, addAccount, addCategory, normalizeBudget, setAssigned, moveMoney } from "../js/mutate.js?v=1120";
import { exportData, recordsForPush } from "../js/store.js?v=1120";
import { fmt, monthKey } from "../js/util.js?v=1120";
import { opMove } from "../js/op.js?v=1120";

function sampleBudget() {
  let b = normalizeBudget(freshBudgetShell("Family", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 1000 });
  b = addCategory(b, { name: "Groceries", groupId: "g1" }).budget;
  b = addCategory(b, { name: "Dining Out", groupId: "g1" }).budget;
  return b;
}

function stateOf(b) {
  return { sv: 1, setupComplete: true, activeBudgetId: b.id, activeUserId: "u1", users: [{ userId: "u1" }], budgets: [b] };
}

function keysNamedOp(value, path = "") {
  const hits = [];
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "op") hits.push(path ? `${path}.op` : "op");
      hits.push(...keysNamedOp(v, path ? `${path}.${k}` : k));
    }
  }
  return hits;
}

test("a move sends all its changed records with one op", () => {
  const month = monthKey();
  let b = sampleBudget();
  const groceries = b.categories.find((c) => c.name === "Groceries").id;
  const dining = b.categories.find((c) => c.name === "Dining Out").id;
  b = setAssigned(b, month, groceries, 100);
  b = setAssigned(b, month, dining, 20);
  const before = stateOf(b);
  const afterB = moveMoney(b, month, groceries, dining, 30);
  const after = stateOf(afterB);
  const op = { id: "op-move-1", ...opMove(b, groceries, dining, 30) };
  const recs = recordsForPush(before, after, op);
  assert.ok(recs.length >= 2, `expected several records from a move, got ${recs.length}`);
  const ids = new Set(recs.map((r) => r.op?.id));
  assert.equal(ids.size, 1);
  assert.equal([...ids][0], "op-move-1");
  assert.ok(recs.every((r) => r.op && r.op.action === "move" && r.op.label === op.label));
  assert.ok(recs.every((r) => !r.body || !Object.prototype.hasOwnProperty.call(r.body, "op")));
  const kinds = recs.map((r) => r.kind);
  assert.ok(kinds.includes("assignmentCell"));
  assert.ok(kinds.includes("budget"));
});

test("exported backups contain no op", () => {
  const month = monthKey();
  let b = sampleBudget();
  const groceries = b.categories.find((c) => c.name === "Groceries").id;
  const dining = b.categories.find((c) => c.name === "Dining Out").id;
  b = setAssigned(b, month, groceries, 100);
  b = moveMoney(b, month, groceries, dining, 15);
  const dump = exportData(stateOf(b));
  assert.deepEqual(keysNamedOp(dump), []);
});

test("labels use fmt() money and the category/account names", () => {
  const b = sampleBudget();
  const groceries = b.categories.find((c) => c.name === "Groceries").id;
  const dining = b.categories.find((c) => c.name === "Dining Out").id;
  const label = opMove(b, groceries, dining, 30).label;
  assert.ok(label.includes(fmt(30)));
  assert.ok(label.includes("Groceries"));
  assert.ok(label.includes("Dining Out"));
  assert.match(label, /^Moved /);
});
