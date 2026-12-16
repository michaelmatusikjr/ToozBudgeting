import test from "node:test";
import assert from "node:assert/strict";
import { friendlyDate, friendlyError } from "../js/friendly.js";

test("dates read plainly", () => {
  assert.equal(friendlyDate("2026-12-15", "2026-12-15"), "Tue, Dec 15");
  assert.equal(friendlyDate("2026-12-14", "2026-12-15"), "Mon, Dec 14");
  assert.equal(friendlyDate("2026-12-10", "2026-12-15"), "Thu, Dec 10");
  assert.equal(friendlyDate("2025-12-10", "2026-12-15"), "Wed, Dec 10, 2025");
  assert.equal(friendlyDate("", "2026-12-15"), "");
});

test("errors say what happened", () => {
  assert.match(friendlyError({ status: 0 }), /server|offline/i);
  assert.match(friendlyError({ status: 503 }), /server had a problem/);
  assert.match(friendlyError({ status: 401 }), /signed out/);
  assert.equal(friendlyError(new SyntaxError("Unexpected token < in JSON")), "That file couldn’t be read. Make sure it’s a ToozBudgeting backup (.json).");
  assert.equal(friendlyError(new TypeError("x is undefined")), "Something went wrong. Please try again.");
  assert.equal(friendlyError({ message: "Name is required (BAD_NAME)" }), "Name is required");
});
