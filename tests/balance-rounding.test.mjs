// Balances are summed floats; they must come out in whole cents so a $0 card never reads as owed.
import test from "node:test";
import assert from "node:assert/strict";
import { accountBalances } from "../js/calc.js";

test("account balances carry no sub-cent residue", () => {
  const budget = {
    accounts: [], categories: [],
    creditCards: [{ id: "c1", name: "Card", balance: 0 }],
    transactions: [0.1, 0.2].map((a, i) => ({ id: `t${i}`, accountId: "c1", type: "expense", amount: a, date: "2026-01-01" }))
      .concat([{ id: "p", accountId: "c1", type: "transfer", amount: 0.3, date: "2026-01-02", toAccountId: "x" }]),
  };
  const bal = accountBalances(budget).c1;
  assert.equal(bal, Math.round(bal * 100) / 100);
});
