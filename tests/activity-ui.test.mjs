import { test } from "node:test";
import assert from "node:assert/strict";
import { activityQuery, canManageBudgetAccess } from "../js/account.js?v=1102";
import { activityEmoji } from "../js/activityfmt.js?v=1102";

test("activity filters use the API query names", () => {
  assert.equal(activityQuery({}), "");
  const q = activityQuery({ action: "categorized", user: "u1", from: 10, to: 20, category: "c1", account: "a1", before: "99", limit: 100 });
  assert.equal(q, "?action=categorized&user=u1&from=10&to=20&category=c1&account=a1&before=99&limit=100");
});

test("Members and View only do not get the Activity menu item", () => {
  const member = { token: "t", me: { householdRole: "member", access: { Family: "member" } } };
  const viewer = { token: "t", me: { householdRole: "member", access: { Family: "viewer" } } };
  const owner = { token: "t", me: { householdRole: "owner", access: { Family: "owner" } } };
  assert.equal(canManageBudgetAccess(member, "Family"), false);
  assert.equal(canManageBudgetAccess(viewer, "Family"), false);
  assert.equal(canManageBudgetAccess(owner, "Family"), true);
});

test("bank-sync activity uses the bank emoji", () => {
  assert.equal(activityEmoji("bank-import", "bank"), "🏦");
  assert.equal(activityEmoji("categorized"), "🏷");
});
