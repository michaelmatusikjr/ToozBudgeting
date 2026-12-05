import { test } from "node:test";
import assert from "node:assert/strict";
import { householdRoleOf, ownedBudgets, invitePayload, isHouseholdOwner } from "../js/account.js?v=1111";

test("a household Member has no edit controls; Owners do", () => {
  const owner = { token: "t", me: { householdRole: "owner", role: "owner", access: { Family: "owner" } } };
  const member = { token: "t", me: { householdRole: "member", role: "member", access: { Family: "member" } } };
  assert.equal(isHouseholdOwner(owner), true);
  assert.equal(isHouseholdOwner(member), false);
});

test("invite payload includes householdRole and per-budget roles, defaulting to no access", () => {
  const body = invitePayload("Pat@example.com ", "member", { Family: "member", Private: "none", Secret: "" });
  assert.deepEqual(body, { email: "Pat@example.com", householdRole: "member", budgetRoles: { Family: "member" } });
  assert.equal(householdRoleOf({ role: "viewer" }), "member");
  assert.equal(householdRoleOf({ householdRole: "owner", role: "member" }), "owner");
});

test("only budgets the inviter owns appear for granting access", () => {
  const budgets = [
    { id: "Family", name: "Family" },
    { id: "Private", name: "Private" },
    { id: "Old", name: "Old", archived: true },
  ];
  const owner = { token: "t", me: { householdRole: "owner", access: { Family: "owner", Private: "owner" } } };
  const mo = { token: "t", me: { householdRole: "member", access: { Family: "member", Private: "owner" } } };
  assert.deepEqual(ownedBudgets(owner, budgets).map((b) => b.id), ["Family", "Private"]);
  assert.deepEqual(ownedBudgets(mo, budgets).map((b) => b.id), ["Private"]);
});
