import { test } from "node:test";
import assert from "node:assert/strict";
import { hasBudgetAccess, isViewOnlyBudget, isHouseholdOwner } from "../js/account.js?v=1102";
import { recordsToDropForAccess, explode } from "../js/store.js?v=1102";

test("guest mode is never view-only and can see every local budget", () => {
  assert.equal(isViewOnlyBudget(null, "Family"), false);
  assert.equal(isViewOnlyBudget({ token: null, me: { access: { Family: "viewer" } } }, "Family"), false);
  assert.equal(hasBudgetAccess(null, "Private"), true);
  assert.equal(hasBudgetAccess({ me: { access: {} } }, "Private"), true);
});

test("switching between a Member budget and a View only budget flips read-only", () => {
  const account = {
    token: "t",
    me: { access: { Family: "member", Private: "viewer" }, householdRole: "member", role: "member" },
  };
  assert.equal(isViewOnlyBudget(account, "Family"), false);
  assert.equal(isViewOnlyBudget(account, "Private"), true);
  assert.equal(hasBudgetAccess(account, "Family"), true);
  assert.equal(hasBudgetAccess(account, "Private"), true);
  assert.equal(hasBudgetAccess(account, "Other"), false);
  assert.equal(isHouseholdOwner(account), false);
  assert.equal(isHouseholdOwner({ me: { householdRole: "owner", role: "member" } }), true);
});

test("losing access to Private drops all of its records from the device", () => {
  const state = {
    sv: 1, setupComplete: true, activeBudgetId: "Family", activeUserId: "u1",
    users: [{ userId: "u1" }],
    budgets: [
      { id: "Family", name: "Family", accounts: [{ id: "chk", name: "Checking" }], categories: [], categoryGroups: [], transactions: [{ id: "tf", payee: "Milk", amount: 3, accountId: "chk", type: "expense" }], payees: [], monthlyBudgets: {}, inflows: {} },
      { id: "Private", name: "Private", accounts: [{ id: "pchk", name: "Secret" }], categories: [], categoryGroups: [], transactions: [{ id: "tp", payee: "Hidden", amount: 9, accountId: "pchk", type: "expense" }], payees: [], monthlyBudgets: {}, inflows: {} },
    ],
  };
  const records = [...explode(state).values()];
  const drop = recordsToDropForAccess(records, { Family: "member" });
  assert.ok(drop.includes("budget:Private"));
  assert.ok(drop.includes("account:pchk"));
  assert.ok(drop.includes("tx:tp"));
  assert.ok(!drop.includes("budget:Family"));
  assert.ok(!drop.includes("account:chk"));
  assert.ok(!drop.includes("tx:tf"));
  assert.ok(!drop.includes("app"));
  assert.ok(!drop.includes("user:u1"));
});
