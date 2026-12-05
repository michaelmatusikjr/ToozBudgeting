import { test } from "node:test";
import assert from "node:assert/strict";
import { canManageBudgetAccess, budgetAccessControl, budgetAccessHasOwner } from "../js/account.js?v=1102";

test("people without the right do not see Manage Access", () => {
  const owner = { token: "t", me: { householdRole: "owner", access: { Family: "owner", Private: "owner" } } };
  const mo = { token: "t", me: { householdRole: "member", access: { Family: "member", Private: "owner" } } };
  const val = { token: "t", me: { householdRole: "member", access: { Family: "viewer" } } };
  assert.equal(canManageBudgetAccess(owner, "Family"), true);
  assert.equal(canManageBudgetAccess(mo, "Private"), true);
  assert.equal(canManageBudgetAccess(mo, "Family"), false);
  assert.equal(canManageBudgetAccess(val, "Family"), false);
  assert.equal(canManageBudgetAccess(null, "Family"), false);
});

test("the last Owner can't be removed, with the reason on the disabled control", () => {
  const members = [
    { userId: "mo", name: "Mo", role: "owner", householdRole: "member", locked: false },
    { userId: "nia", name: "Nia", role: "member", householdRole: "member", locked: false },
  ];
  const last = budgetAccessControl(members[0], members, { mo: "owner", nia: "member" });
  assert.equal(last.disabled, true);
  assert.match(last.reason, /at least one owner/i);
  const nia = budgetAccessControl(members[1], members, { mo: "owner", nia: "member" });
  assert.equal(nia.disabled, false);
  const withOlivia = [
    { userId: "olivia", name: "Olivia", role: "owner", householdRole: "owner", locked: true },
    ...members,
  ];
  const mo = budgetAccessControl(members[0], withOlivia, { olivia: "owner", mo: "owner", nia: "member" });
  assert.equal(mo.disabled, false);
  const locked = budgetAccessControl(withOlivia[0], withOlivia, {});
  assert.equal(locked.disabled, true);
  assert.match(locked.reason, /Household Owners/i);
  assert.equal(budgetAccessHasOwner(members, { mo: "member", nia: "member" }), false);
});
