// A card payment from the bank gets a placeholder bank side; deleting it brings back the unmatched state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { freshBudgetShell, addAccount, addCreditCard, normalizeBudget, deleteTransactions } from "../js/mutate.js";
import { ensurePaymentPartner } from "../js/mutate/transactions.js";
import { moneyCheck } from "../js/calc.js";

function setup(id) {
  let b = normalizeBudget(freshBudgetShell("T", "u1"));
  b = addAccount(b, { name: "Checking", type: "checking", balance: 1000 });
  b = addCreditCard(b, { name: "Visa", balance: 0 });
  const card = b.creditCards[0];
  const tx = { id, date: "2026-12-10", payee: "Payment", type: "payment", accountId: card.id, amount: 100, paymentLinkStatus: "broken", paymentFromAccountId: b.accounts[0].id, cleared: true };
  const txs = ensurePaymentPartner(b, [...b.transactions, tx], id, null);
  return { b: { ...b, transactions: txs }, id };
}

test("bank-sourced card payment gets a placeholder", () => {
  const { b } = setup("plaid-b-1");
  const ph = b.transactions.find((t) => t.placeholder);
  assert.ok(ph && ph.placeholderAt && ph.cleared === false && ph.paymentLinkStatus === "linked");
  assert.equal(moneyCheck(b, "2026-12"), null);
});

test("typed payment makes a normal partner", () => {
  const { b } = setup("typed-1");
  assert.equal(b.transactions.some((t) => t.placeholder), false);
});

test("deleting the placeholder keeps the card side, unmatched", () => {
  const { b, id } = setup("plaid-b-1");
  const ph = b.transactions.find((t) => t.placeholder);
  const out = deleteTransactions(b, [ph.id]);
  assert.equal(out.transactions.find((t) => t.id === id).paymentLinkStatus, "broken");
});
