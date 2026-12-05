import { test } from "node:test";
import assert from "node:assert/strict";
import { amountDigits, amountEntryValue, amountEntryText, amountEntryFromText } from "../js/util.js?v=1110";

test("the last two digits typed are the cents", () => {
  assert.equal(amountEntryValue("100"), 1);
  assert.equal(amountEntryText("100"), "$1.00");
  assert.equal(amountEntryValue("5"), 0.05);
  assert.equal(amountEntryValue("2314"), 23.14);
  assert.equal(amountEntryText("123456"), "$1,234.56");
  assert.equal(amountEntryValue(""), 0);
});

test("an existing amount comes back as the same digits", () => {
  assert.equal(amountDigits(23.14), "2314");
  assert.equal(amountDigits(-5), "500");
  assert.equal(amountDigits(0.1 + 0.2), "30");
  assert.equal(amountDigits(0), "");
  for (const v of [0.01, 1, 19.99, 1234.5]) assert.equal(amountEntryValue(amountDigits(v)), v);
});

test("math: + and − add amounts; × and ÷ take a plain count", () => {
  assert.equal(amountEntryValue("100+250"), 3.5);
  assert.equal(amountEntryValue("1000-250"), 7.5);
  assert.equal(amountEntryValue("2500*3"), 75);
  assert.equal(amountEntryValue("1000/4"), 2.5);
  assert.equal(amountEntryText("2500*3", { spaced: true }), "$25.00 × 3");
  assert.equal(amountEntryValue("100+"), 1, "a trailing operator is ignored");
  assert.equal(amountEntryValue("-500"), -5);
});

test("typed text with $ , and . reads back as the same entry", () => {
  assert.equal(amountEntryFromText("$1,234.56"), "123456");
  assert.equal(amountEntryFromText(amountEntryText("100+250")), "100+250");
  assert.equal(amountEntryFromText(amountEntryText("2500*3")), "2500*3");
  assert.equal(amountEntryFromText("-$5.00"), "-500");
});
