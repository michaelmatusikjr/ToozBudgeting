import test from "node:test";
import assert from "node:assert/strict";
import { splitMoney, maskText, PLACEHOLDER } from "../js/amounttext.js";

test("splitMoney finds every amount and keeps the words", () => {
  const p = splitMoney("Moved −$1,234.50 to Food, +$5.00 left, $0.00");
  assert.deepEqual(p.filter((x) => x.money).map((x) => x.text), ["−$1,234.50", "+$5.00", "$0.00"]);
  assert.equal(p.map((x) => x.text).join(""), "Moved −$1,234.50 to Food, +$5.00 left, $0.00");
});
test("placeholder is the same for every amount", () => {
  assert.equal(PLACEHOLDER, "$8,888");
  assert.equal(maskText("Groceries $4.50 and $12,000.00"), "Groceries hidden amount and hidden amount");
});
