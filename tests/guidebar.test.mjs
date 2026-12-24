import test from "node:test";
import assert from "node:assert/strict";
import { barFor } from "../js/guided/bar.js";

test("Guide bottom buttons", () => {
  assert.deepEqual(barFor({}, {}, false), ["full", "settings"]);
  assert.deepEqual(barFor({}, {}, true), ["full"]);
  assert.deepEqual(barFor({ d: {} }, {}, false), ["back", "cancel"]);
  assert.deepEqual(barFor({}, { bar: "cancel" }, true), ["cancel"]);
  assert.deepEqual(barFor({}, { bar: "back" }, true), ["back"]);
  assert.deepEqual(barFor({}, { bar: "flow" }, false), ["back", "cancel"]);
});
