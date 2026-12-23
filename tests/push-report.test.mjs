import { test } from "node:test";
import assert from "node:assert/strict";
// push.js pulls in browser modules that look at window on import.
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false }) };
const { testReport } = await import("../js/push.js");

test("test notification report: where it went and what happened here", () => {
  const phone = { service: "apple", ok: true }, desk = { service: "google", ok: true, here: true };
  const got = testReport({ devices: [phone, phone, desk], here: desk, arrived: true });
  assert.equal(got[0], "Sent to: Apple (iPhone, iPad or Mac) × 2, Chrome or similar.");
  assert.match(got[1], /received it/);
  assert.match(testReport({ devices: [desk], here: desk })[1], /hasn’t arrived/);
  assert.match(testReport({ devices: [phone], here: null })[1], /not signed up/);
  assert.match(testReport({ devices: [], here: null, blocked: true })[1], /blocked/);
});
