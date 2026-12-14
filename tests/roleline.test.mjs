import { test } from "node:test";
import assert from "node:assert/strict";
import { roleLine } from "../js/account.js";

const budgets = [{ id: "fam", name: "Family" }, { id: "fun", name: "Fun" }, { id: "old", name: "Old", archived: true }];

test("one role line per person: account owner, or each budget they can open", () => {
  assert.equal(roleLine({ householdRole: "owner", budgetRoles: { fam: "spender" } }, budgets), "Account owner");
  assert.equal(roleLine({ householdRole: "member", budgetRoles: { fam: "owner", fun: "spender" } }, budgets), "Budget owner: Family · Spender: Fun");
  assert.equal(roleLine({ householdRole: "member", budgetRoles: { old: "owner", gone: "owner" } }, budgets), "No budgets yet");
  assert.doesNotMatch(roleLine({ role: "member", budgetRoles: {} }, budgets), /Member/);
});
