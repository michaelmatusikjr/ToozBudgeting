/** Per-person bank push preferences: pause and muted budgets. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, OWNER } from "./helpers.mjs";
import { cleanPrefs, wantsPush } from "../src/pushprefs.js";

test("wantsPush: pause, muted budgets, unlinked accounts", () => {
  const at = 1000;
  assert.ok(wantsPush(undefined, ["a"], at));
  assert.ok(!wantsPush({ pausedUntil: 2000, muted: [] }, ["a"], at));
  assert.ok(wantsPush({ pausedUntil: 500, muted: [] }, ["a"], at), "an expired pause is over");
  assert.ok(!wantsPush({ pausedUntil: 0, muted: ["a"] }, ["a"], at));
  assert.ok(wantsPush({ pausedUntil: 0, muted: ["a"] }, ["a", "b"], at), "one unmuted budget still pushes");
  assert.ok(wantsPush({ pausedUntil: 0, muted: ["a"] }, [], at), "unlinked accounts always push");
  assert.deepEqual(cleanPrefs("junk"), { pausedUntil: 0, muted: [] });
});

test("/push/prefs reads, saves and keeps each person's own", async () => {
  const t = setup();
  const owner = await t.signIn(OWNER);
  assert.deepEqual((await t.call("POST", "/push/prefs", {}, owner.auth)).data, { pausedUntil: 0, muted: [] });
  assert.equal((await t.call("POST", "/push/prefs", {}, undefined)).status, 401);
  const r = await t.call("POST", "/push/prefs", { muted: ["b1", "b1", "b2"], pausedUntil: 5 }, owner.auth);
  assert.deepEqual(r.data, { pausedUntil: 5, muted: ["b1", "b2"] });
  assert.deepEqual((await t.call("POST", "/push/prefs", { pausedUntil: 0 }, owner.auth)).data, { pausedUntil: 0, muted: ["b1", "b2"] });
  assert.equal((await t.call("POST", "/push/prefs", { muted: "x" }, owner.auth)).status, 400);
});
