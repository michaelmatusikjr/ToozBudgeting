import test from "node:test";
import assert from "node:assert/strict";
import { orderCategoryOptions, seemsCardPayment } from "../js/views/transactions/catorder.js";

const cats = ["groc", "house", "fun", "gas", "dining", "gifts"];
const tx = (categoryId, payee, over) => ({ type: "expense", accountId: "chk", amount: 1, categoryId, payee, originalPayee: payee, categoryConfirmed: true, ...over });
const many = (n, ...args) => Array.from({ length: n }, () => tx(...args));
const budget = {
  categories: [...cats.map((id) => ({ id })), { id: "cc", creditCardId: "visa" }],
  payees: [],
  transactions: [
    ...many(10, "groc", "Target"), ...many(2, "house", "Target"), tx("fun", "Target"),
    ...many(30, "gas", "Shell"), ...many(5, "house", "Ikea"),
    ...many(9, "gifts", "Target", { categoryConfirmed: false }),
  ],
};
const options = [{ value: "", label: "No category" }, ...[...cats, "cc"].map((id) => ({ value: id, label: id, group: "G" }))];
const order = (opts) => orderCategoryOptions(budget, options, opts).map((o) => o.value);

test("the payee's own categories lead, then the most used overall, then card payments", () => {
  assert.deepEqual(order({ payee: "target" }), ["groc", "house", "fun", "gas", "dining", "gifts", "cc", ""]);
});

test("ties go to the category with more available", () => {
  assert.deepEqual(order({ payee: "Nobody", available: { dining: 50, gifts: 5 } }).slice(3, 6), ["fun", "dining", "gifts"]);
});

test("a card payment puts the payment categories first", () => {
  assert.equal(order({ payee: "Visa", cardPayment: true })[0], "cc");
  assert.equal(seemsCardPayment(tx(null, "Chase Autopay")), true);
  assert.equal(seemsCardPayment(tx(null, "x", { type: "payment" })), true);
  assert.equal(seemsCardPayment(tx("groc", "Target")), false);
});

test("the category group stays searchable and an unconfirmed guess teaches nothing", () => {
  const out = orderCategoryOptions(budget, options, { payee: "Target" });
  assert.equal(out[0].group, "Used for Target");
  assert.equal(out[0].find, "G");
  assert.equal(out.find((o) => o.value === "gifts").group, "Everything else");
});
