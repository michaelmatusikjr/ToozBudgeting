import { test } from "node:test";
import assert from "node:assert/strict";
import { displayName, payeeUseCount } from "../js/payees.js";
import { renamePayee } from "../js/mutate/categories.js";

const shown = (b) => b.transactions.map((t) => displayName(b, t.originalPayee || t.payee));

function sample() {
  return {
    payees: [{ id: "p1", name: "SQ *JOES COFFEE 123", canonicalName: "Joes Coffee" }],
    transactions: [
      { id: "a", payee: "Joes Coffee", originalPayee: "Joes Coffee", amount: 5 },
      { id: "b", payee: "SQ *JOES COFFEE 123", originalPayee: "SQ *JOES COFFEE 123", amount: 4 },
      { id: "c", payee: "Joes Coffee", originalPayee: "Joes Coffee", amount: 3 },
      { id: "d", payee: "Target", originalPayee: "Target", amount: 9 },
      { id: "s", payee: "Joes Coffee", originalPayee: "Joes Coffee", subtype: "starting_balance", amount: 0 },
    ],
  };
}

test("payeeUseCount counts other transactions shown with that payee, not starting balances", () => {
  assert.equal(payeeUseCount(sample(), "Joes Coffee", "a"), 2);
  assert.equal(payeeUseCount(sample(), "Target", "a"), 1);
  assert.equal(payeeUseCount(sample(), "", "a"), 0);
});

test("renamePayee changes every transaction shown with the old payee and keeps bank names", () => {
  const b = renamePayee(sample(), "Joes Coffee", "Joe's Coffee Shop");
  assert.deepEqual(shown(b).slice(0, 4), ["Joe's Coffee Shop", "Joe's Coffee Shop", "Joe's Coffee Shop", "Target"]);
  assert.equal(b.transactions[1].originalPayee, "SQ *JOES COFFEE 123");
});

test("renamePayee leaves the budget alone for a blank or unchanged name", () => {
  const b = sample();
  assert.equal(renamePayee(b, "Joes Coffee", "  "), b);
  assert.equal(renamePayee(b, "Joes Coffee", "Joes Coffee"), b);
});
