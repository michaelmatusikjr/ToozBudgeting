import { test } from "node:test";
import assert from "node:assert/strict";
import { joinLink, joinMessage } from "../js/login.js";
import { isJoinCode } from "../js/account.js";

test("join links carry the code in the hash, so it never reaches a server log", () => {
  const code = "i_AbCdEfGhIjKlMn.0123456789abcdefghijABCDEFGHIJ_-";
  assert.equal(isJoinCode(code), true);
  assert.equal(isJoinCode("i_short.x"), false);
  assert.ok(joinLink(code).endsWith(`#join=${code}`));
  assert.match(joinMessage(code, { name: "Sam", householdName: "Matusik" }), /Sam, join our ToozBudgeting household \(Matusik\)/);
  assert.match(joinMessage(code), /sign in with your Google account/);
  assert.doesNotMatch(joinMessage(code), /password/);
});
