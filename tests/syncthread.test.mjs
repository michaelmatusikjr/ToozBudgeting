import test from "node:test";
import assert from "node:assert/strict";
import { pullStep } from "../js/syncthread.js";

test("the thread fills with the pull and arms only when full", () => {
  assert.deepEqual(pullStep(-20), { fill: 0, armed: false });
  assert.deepEqual(pullStep(64), { fill: 0.5, armed: false });
  assert.deepEqual(pullStep(128), { fill: 1, armed: true });
  assert.deepEqual(pullStep(900), { fill: 1, armed: true });
});
