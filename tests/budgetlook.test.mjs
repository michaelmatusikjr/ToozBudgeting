/** Spending bars on the Budget: how much of a category's money this month is spent (activity: spending positive). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spendFill, lookOn } from "../js/budgetlook.js";

test("the bar is what's spent out of what's spent plus what's left", () => {
  assert.equal(spendFill(155, 45), 155 / 200);
  assert.equal(spendFill(65, 0), 1, "all spent, nothing left");
  assert.equal(spendFill(138, 1179), 138 / 1317);
});

test("overspent is a full bar; nothing spent is no bar", () => {
  assert.equal(spendFill(1850, -925), 1);
  assert.equal(spendFill(0, -10), 1, "negative without spending this month (carried over) still shows");
  assert.equal(spendFill(0, 170), null);
  assert.equal(spendFill(0, 0), null);
  assert.equal(spendFill(-25, 300), null, "money coming in (a refund) isn't spending");
});

test("both looks are on until turned off on this device", () => {
  assert.equal(lookOn(undefined), true);
  assert.equal(lookOn(null), true);
  assert.equal(lookOn(true), true);
  assert.equal(lookOn(false), false);
});
