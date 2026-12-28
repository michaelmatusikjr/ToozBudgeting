import test from "node:test";
import assert from "node:assert/strict";
import { barFor } from "../js/guided/bar.js";

test("Guide bottom buttons", () => {
  assert.deepEqual(barFor({}, {}), []);
  assert.deepEqual(barFor({ d: {} }, {}), ["back", "cancel"]);
  assert.deepEqual(barFor({}, { bar: "cancel" }), ["cancel"]);
  assert.deepEqual(barFor({}, { bar: "back" }), ["back"]);
  assert.deepEqual(barFor({}, { bar: "flow" }), ["back", "cancel"]);
});
