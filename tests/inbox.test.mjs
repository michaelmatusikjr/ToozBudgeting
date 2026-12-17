import test from "node:test";
import assert from "node:assert/strict";
import { pruneInbox } from "../js/inbox.js";

test("pruneInbox drops read items older than 30 days and caps at 100", () => {
  const now = Date.now();
  const list = [
    { id: "a", ts: now, read: false },
    { id: "b", ts: now - 40 * 864e5, read: true },
    { id: "c", ts: now - 40 * 864e5, read: false },
  ];
  assert.deepEqual(pruneInbox(list, now).map((i) => i.id), ["a", "c"]);
  const many = Array.from({ length: 150 }, (_, i) => ({ id: "x" + i, ts: now, read: false }));
  assert.equal(pruneInbox(many, now).length, 100);
});
