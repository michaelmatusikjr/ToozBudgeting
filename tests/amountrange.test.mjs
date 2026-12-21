import test from "node:test";
import assert from "node:assert/strict";
import { inWholeRange } from "../js/amountrange.js";

test("whole numbers match everything that rounds down to them, width set by trailing zeros", () => {
  assert.ok(inWholeRange(2999.99, "2000") && inWholeRange(-2000, "2000"));
  assert.ok(!inWholeRange(3000, "2000") && !inWholeRange(1999.99, "2000"));
  assert.ok(inWholeRange(2199.99, "2100") && !inWholeRange(2200, "2100"));
  assert.ok(inWholeRange(38.99, "38") && !inWholeRange(39, "38") && !inWholeRange(37.99, "38"));
  assert.ok(inWholeRange(0.5, "0") && !inWholeRange(1, "0"));
  assert.ok(inWholeRange(126.4, "12640") && !inWholeRange(126.4, "64") && !inWholeRange(126.4, "1264"));
});

test("labels show the typed digits with x for rounded places", async () => {
  const { rangeLabel } = await import("../js/amountrange.js");
  assert.equal(rangeLabel("64"), "$64.xx");
  assert.equal(rangeLabel("2000"), "$2,xxx.xx");
  assert.equal(rangeLabel("2100"), "$2,1xx.xx");
});
