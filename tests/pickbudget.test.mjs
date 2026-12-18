import test from "node:test";
import assert from "node:assert/strict";
import { budgetChoices, pickerStep, skipPicker, pickerKey } from "../js/pickbudget.js";
import { explode, assemble } from "../js/store.js";

const b = (id, extra = {}) => ({ id, name: id, ...extra });
const acct = (access, extra = {}) => ({ token: "t", linked: true, me: { householdRole: "member", access }, ...extra });

test("choices leave out archived budgets and ones without access", () => {
  const state = { budgets: [b("a"), b("b", { archived: true }), b("c")] };
  assert.deepEqual(budgetChoices(state, acct({ a: "owner", b: "owner" })).map((x) => x.id), ["a"]);
  assert.deepEqual(budgetChoices(state, acct({}, { me: { householdRole: "owner", access: {} } })).map((x) => x.id), ["a", "c"]);
});

test("waits for the household before choosing", () => {
  const state = { budgets: [b("a"), b("c")] };
  assert.equal(pickerStep(state, acct({ a: "owner", c: "spender" }, { linked: false }), {}), "wait");
  assert.equal(pickerStep({ budgets: [] }, acct({}), { busy: true }), "wait");
});

test("two or more budgets ask; one or none skip", () => {
  assert.equal(pickerStep({ budgets: [b("a"), b("c")] }, acct({ a: "owner", c: "spender" }), {}), "pick");
  assert.equal(pickerStep({ budgets: [b("a")] }, acct({ a: "owner" }), {}), "skip");
  assert.equal(pickerStep({ budgets: [] }, acct({}), {}), "skip");
  assert.equal(pickerStep({ budgets: [] }, acct({}, { linked: false }), { error: "offline" }), "skip");
});

test("skipping clears the flag and opens a budget this person can see", () => {
  const state = { pickBudget: true, activeBudgetId: "x", budgets: [b("x"), b("a")] };
  const next = skipPicker(state, acct({ a: "owner" }));
  assert.equal(next.pickBudget, false);
  assert.equal(next.activeBudgetId, "a");
  assert.equal(skipPicker({ ...state, activeBudgetId: "a" }, acct({ a: "owner" })).activeBudgetId, "a");
});

test("the picker flag stays on this device across a reload", () => {
  const state = { sv: 1, setupComplete: false, activeBudgetId: null, activeUserId: null, pickBudget: true, users: [], budgets: [] };
  const recs = explode(state);
  assert.equal(recs.get("app").body.pickBudget, true);
  assert.equal(assemble(recs).pickBudget, true);
  assert.equal(assemble(explode({ ...state, pickBudget: false })).pickBudget, false);
});

test("a sync tick keeps the picker that is on screen, so one tap opens a budget", () => {
  const state = { budgets: [b("a"), b("c")] };
  const a = acct({ a: "owner", c: "owner" });
  assert.equal(pickerStep(state, a, { busy: true }), "wait", "the first sync finishes before the picker shows");
  assert.equal(pickerStep(state, a, { busy: true }, true), "pick", "a later sync doesn't swap the picker for the loading screen");
  const key = pickerKey(state, a, "2026-12");
  assert.equal(pickerKey({ budgets: [b("a"), b("c")] }, a, "2026-12"), key, "same budgets, same key: the cards aren't rebuilt");
  assert.notEqual(pickerKey({ budgets: [b("a"), b("c", { name: "Renamed" })] }, a, "2026-12"), key);
});
