import { test } from "node:test";
import assert from "node:assert/strict";
import { payeeUseCount } from "../js/payees.js";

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
