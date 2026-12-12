import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanUsername, loginProblem, passwordKey, newSalt, joinLink, joinMessage } from "../js/login.js";
import { isJoinCode } from "../js/account.js";

test("usernames follow the server's rule", () => {
  assert.equal(cleanUsername("  Mick.M "), "mick.m");
  assert.equal(cleanUsername("ab"), null);
  assert.equal(cleanUsername("-mick"), null);
  assert.equal(cleanUsername("mick matusik"), null);
  assert.equal(loginProblem("mick", "short", "short"), "Use at least 8 characters for the password.");
  assert.equal(loginProblem("mick", "longenough", "different"), "The two passwords don’t match.");
  assert.equal(loginProblem("mick", "longenough", "longenough"), "");
});

test("the password key matches the server's 43-character format and is repeatable", async () => {
  const salt = newSalt();
  assert.equal(salt.length, 43);
  const a = await passwordKey("hunter22", salt, 1000);
  const b = await passwordKey("hunter22", salt, 1000);
  assert.equal(a, b);
  assert.equal(a.length, 43);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(await passwordKey("hunter23", salt, 1000), a);
});

test("join links carry the code in the hash, so it never reaches a server log", () => {
  const code = "i_AbCdEfGhIjKlMn.0123456789abcdefghijABCDEFGHIJ_-";
  assert.equal(isJoinCode(code), true);
  assert.equal(isJoinCode("i_short.x"), false);
  assert.ok(joinLink(code).endsWith(`#join=${code}`));
  assert.match(joinMessage(code, { name: "Sam", householdName: "Matusik" }), /Sam, join our ToozBudgeting household \(Matusik\)/);
  assert.match(joinMessage(code, { reset: true }), /24 hours/);
});
