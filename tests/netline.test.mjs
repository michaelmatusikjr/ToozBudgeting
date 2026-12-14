import { test } from "node:test";
import assert from "node:assert/strict";

import { netText } from "../js/netline.js";

test("offline line: says offline and how many changes wait, only for a signed-in device", () => {
  assert.equal(netText({ offline: true, pending: 3 }, true), "Offline · 3 changes waiting to sync");
  assert.equal(netText({ offline: true, pending: 1 }, true), "Offline · 1 change waiting to sync");
  assert.equal(netText({ offline: true, pending: 0 }, true), "Offline · changes save on this device");
  assert.equal(netText({ offline: true, pending: 3 }, false), "");
});

test("online, the line shows only when changes wait after a sync that didn't reach the server", () => {
  assert.equal(netText({ offline: false, pending: 2 }, true), "");
  assert.equal(netText({ offline: false, pending: 2, error: "Can’t reach the sync server" }, true), "2 changes waiting to sync");
  assert.equal(netText({ offline: false, pending: 2, error: "x", busy: true }, true), "");
  assert.equal(netText({ offline: false, pending: 0, error: "x" }, true), "");
});
