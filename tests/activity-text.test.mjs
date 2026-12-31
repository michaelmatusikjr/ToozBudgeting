import test from "node:test";
import assert from "node:assert/strict";
import { describeEvent } from "../js/activitytext.js";

const budget = {
  categories: [{ id: "n", name: "Nails" }, { id: "g", name: "Groceries" }],
  accounts: [{ id: "c", name: "Checking" }], categoryGroups: [{ id: "e", name: "Everyday" }],
  transactions: [{ id: "1", payee: "Kroger", amount: 5, date: "2026-12-01", type: "expense" }],
};
const ev = (targetKind, before, after, more = {}) => ({ targetKind, targetId: "n", label: "Edited something", before: before && JSON.stringify(before), after: after && JSON.stringify(after), ...more });
const say = (...a) => describeEvent(ev(...a), budget).text;
const cat = { id: "n", name: "Nails", groupId: "e" };

test("a new drawing says which, from what to what", () => {
  assert.equal(say("category", cat, { ...cat, icon: "paint-brush" }), "Changed the category Nails: drawing Default → Paint brush");
});

test("goal, note, month note, assigned amount and payee default all say from and to", () => {
  assert.match(say("category", { goal: null }, { goal: { type: "monthly", target: 50 } }), /category Nails: goal No goal → Monthly: \$50\.00/);
  assert.match(say("category", cat, { ...cat, note: "polish" }), /note None → polish/);
  assert.match(say("note", { month: "2026-12", notes: {} }, { month: "2026-12", notes: { n: "gel" } }), /note on Nails \(Dec 2026\) none → gel/);
  assert.match(say("assignmentCell", { amount: 0, month: "2026-12" }, { amount: 40, month: "2026-12", categoryId: "g" }), /Groceries: assigned for Dec 2026 \$0\.00 → \$40\.00/);
  assert.match(say("payee", { name: "Kroger", defaultCategoryId: "" }, { name: "Kroger", defaultCategoryId: "g" }), /payee Kroger: default category None → Groceries/);
});

test("older entries with only the changed field still name the transaction", () => {
  assert.match(say("transaction", { cleared: false }, { cleared: true }, { targetId: "1" }), /transaction Kroger \(\$5\.00, .*\): cleared No → Yes/);
});

test("budget header changes say what, and bookkeeping-only entries are hidden", () => {
  assert.match(say("budget", { name: "Home", mergeExcludeWords: ["TST*"] }, { name: "Home", mergeExcludeWords: [] }), /words ignored when combining payees TST\* → None/);
  assert.match(say("budget", { name: "Home", bankLinks: {} }, { name: "Home", bankLinks: { accounts: { p1: { name: "Chase", mask: "1234", target: "c" } } } }), /Bank account Chase ••1234|bank account Chase ••1234/);
  assert.equal(describeEvent(ev("category", cat, { ...cat, updatedAt: 9 }), budget).hidden, true);
  assert.equal(describeEvent(ev("assignment", null, { month: "2026-12" }, { label: "Added a assignment" }), budget).hidden, true);
});

test("money moves name both ends; bank syncs count and name what came in", () => {
  assert.equal(say("budget", null, { type: "undo", month: "2026-12", entries: [{ from: "g", to: "rta", amount: 5 }] }), "Undid a move: $5.00 from Groceries to Ready to Assign");
  const sync = describeEvent({ source: "bank", label: "🏦 Bank sync (applied on iPhone)", after: JSON.stringify({ bankRows: [{ t: "transaction", k: "added", id: "9", p: "Shell" }] }) }, budget);
  assert.equal(sync.text, "🏦 Bank sync: 1 new (Shell)");
});

test("several items changed together are each listed", () => {
  const out = describeEvent(ev("category", cat, { ...cat, icon: "star", _also: [{ kind: "category", id: "g", before: { name: "Groceries" }, after: { name: "Food" } }] }), budget);
  assert.match(out.text, /and 1 more change$/);
  assert.equal(out.changes.length, 2);
  const old = describeEvent(ev("category", cat, { ...cat, icon: "star" }, { label: "Edited the category Nails; Edited the category Groceries" }), budget);
  assert.equal(old.incomplete, true);
});

test("a category choice saved with payee records still reads as the category choice", () => {
  const label = "Categorized Home Depot → Furniture · $25.18";
  const out = describeEvent(ev("payee", null, { shownAs: ["Depop", "Venmo"] }, { action: "categorized", label }), budget);
  assert.equal(out.text, label);
  assert.equal(out.hidden, false);
});

test("picking a suggested category reads as no category to that one, old entries too", () => {
  const tx = { id: "t", payee: "Kroger", amount: -5, date: "2026-12-03", type: "expense", categoryId: "n" };
  const out = describeEvent(ev("transaction", { ...tx, categoryConfirmed: false }, { ...tx, categoryConfirmed: true }, { label: "Approved Kroger → Nails" }), budget);
  assert.match(out.text, /category none → Nails$/);
  assert.doesNotMatch(JSON.stringify(out), /pprov/);
  const flags = [{ categoryConfirmed: false }, { categoryConfirmed: true }];
  assert.match(say("transaction", ...flags, { categoryId: "n" }), /category none → Nails$/);
  assert.equal(say("transaction", ...flags), "Set a category (which one wasn’t saved)");
});
