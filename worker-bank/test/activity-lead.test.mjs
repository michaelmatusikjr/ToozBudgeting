// Which change an activity entry is about when one save holds several.
import test from "node:test";
import assert from "node:assert/strict";
import { buildEvents } from "../src/activity.js";

test("a category choice leads over payee records saved with it", () => {
  const op = { id: "op1", action: "categorized", label: "Categorized Shop → Fun" };
  const payee = (n) => ({ id: `payee:${n}`, kind: "payee", budgetId: "b", t: 2, op, body: JSON.stringify({ id: n, name: n, suggestedCategoryId: "c" }) });
  const tx = { id: "tx:1", kind: "transaction", budgetId: "b", t: 2, op, body: JSON.stringify({ id: "1", payee: "Shop", categoryId: "c" }) };
  const old = (r, body) => [r.id, { id: r.id, kind: r.kind, budget_id: "b", deleted: 0, body: JSON.stringify(body) }];
  const recs = [payee("A"), payee("B"), tx];
  const previousById = new Map([old(recs[0], { id: "A", name: "A", defaultCategoryId: "c" }), old(recs[1], { id: "B", name: "B", defaultCategoryId: "c" }), old(tx, { id: "1", payee: "Shop", categoryId: null })]);
  const [e] = buildEvents({ session: { householdId: "h", user: { id: "u" } }, landed: recs, previousById });
  assert.equal(e.target_kind, "transaction");
  assert.equal(e.target_id, "1");
  assert.equal(e.category_id, "c");
});
