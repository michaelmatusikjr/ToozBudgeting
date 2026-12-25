import { test } from "node:test";
import assert from "node:assert/strict";
import { toTitleCase, fixApostropheCaps } from "../js/util.js";
import { payeeFromPlaid } from "../js/bankmap.js";
import { displayName, payeeSuggestedCategory, canonicalNames, originalsForCanonical } from "../js/payees.js";

test("title case keeps the letter after an apostrophe small", () => {
  assert.equal(toTitleCase("newk's"), "Newk's");
  assert.equal(toTitleCase("raising cane’s chicken"), "Raising Cane’s Chicken");
  assert.equal(toTitleCase("don't we'll they're i'd i've ma'm"), "Don't We'll They're I'd I've Ma'm");
  assert.equal(toTitleCase("o'brien's pub"), "O'Brien's Pub");
  assert.equal(toTitleCase("kohl's"), "Kohl's");
  assert.equal(toTitleCase("Already Fine"), "Already Fine");
});

test("all-caps and name prefixes are left alone", () => {
  assert.equal(fixApostropheCaps("MCDONALD'S"), "MCDONALD'S");
  assert.equal(fixApostropheCaps("D'Arcy O'Neil"), "D'Arcy O'Neil");
  assert.equal(fixApostropheCaps("Newk'Sandwich"), "Newk'Sandwich");
  assert.equal(fixApostropheCaps("Rock 'N Roll"), "Rock 'N Roll");
});

test("bank names in capitals come out right", () => {
  assert.equal(payeeFromPlaid({ name: "NEWK'S EATERY" }), "Newk's Eatery");
  assert.equal(payeeFromPlaid({ merchant_name: "Chili's" }), "Chili's");
});

test("names stored with the old capital show right and keep their category", () => {
  const budget = {
    payees: [{ id: "p1", name: "Newk'S", canonicalName: "Newk'S", suggestedCategoryId: "food" }],
    transactions: [{ id: "t1", payee: "Newk'S", originalPayee: "Newk'S" }, { id: "t2", payee: "Newk's", originalPayee: "Newk's" }],
  };
  assert.equal(displayName(budget, "Newk'S"), "Newk's");
  assert.equal(payeeSuggestedCategory(budget, "Newk's"), "food");
  assert.deepEqual(canonicalNames(budget), ["Newk's"]);
  assert.deepEqual(originalsForCanonical(budget, "Newk's").sort(), ["Newk'S", "Newk's"]);
});
