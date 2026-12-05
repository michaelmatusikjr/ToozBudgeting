import test from "node:test";
import assert from "node:assert/strict";
import { arcAngles, pickIndex } from "../js/arc.js";

test("arc angles leave a neutral gap in the middle", () => {
  const a = arcAngles(5);
  assert.equal(a.length, 5);
  assert.deepEqual(a.filter((x) => x < 0).length, 3);
  for (const x of a) assert.ok(Math.abs(x) >= 20);
  assert.ok(a[0] < a[1] && a[1] < a[2], "top to bottom");
});

test("pickIndex: center of the arc picks nothing, sliding up or down picks the item there", () => {
  const a = arcAngles(5), cx = 390, cy = 400, R = 150;
  const at = (deg, r = R) => [cx - Math.cos((deg * Math.PI) / 180) * r, cy + Math.sin((deg * Math.PI) / 180) * r];
  assert.equal(pickIndex(a, cx, cy, ...at(0)), -1, "neutral center");
  assert.equal(pickIndex(a, cx, cy, cx - 20, cy), -1, "too close to the edge");
  a.forEach((deg, i) => assert.equal(pickIndex(a, cx, cy, ...at(deg)), i));
  assert.equal(pickIndex(a, 0, cy, Math.cos((a[3] * Math.PI) / 180) * R, cy + Math.sin((a[3] * Math.PI) / 180) * R), 3, "left side mirrors");
});
