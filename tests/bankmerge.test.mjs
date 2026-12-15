// Merged from (both sides of a bank merge) and the wrong-account suggestion.
import { test } from "node:test";
import assert from "node:assert/strict";
import { freshBudgetShell, addAccount, addCreditCard, addCategory, addTransaction, normalizeBudget, reconcileAccount } from "../js/mutate.js";
import { applyBankBatch, setBankLink, findBankTx } from "../js/bankmap.js";
import { wrongAccountPairs, mergeWrongAccount, keepSeparate } from "../js/bankmerge.js";
import { mergeSides } from "../js/txInfo.js";
import { collectReminders } from "../js/notify.js";

function fixture() {
  let b = normalizeBudget(freshBudgetShell("Test", "u1"));
  b = addAccount(b, { name: "Cash", type: "cash", balance: 300 });
  b = addCreditCard(b, { name: "Chase Sapphire", balance: 0 });
  b = { ...b, categoryGroups: [{ id: "g1", name: "Everyday" }] };
  b = addCategory(b, { name: "Groceries", groupId: "g1" }).budget;
  b = { ...b, transactions: b.transactions.map((t) => ({ ...t, date: "2026-11-01" })) };
  const cash = b.accounts[0].id; const card = b.creditCards[0].id;
  b = setBankLink(b, "p-card", card, { itemId: "i1", institution: "Chase", name: "Sapphire", mask: "4242" });
  return { b, cash, card, groc: b.categories.find((c) => c.name === "Groceries").id };
}
const T = (id, amount, extra = {}) => ({
  transaction_id: id, account_id: "p-card", amount, date: "2026-12-10", name: "TOM THUMB #123", merchant_name: "Tom Thumb",
  pending: false, pending_transaction_id: null, pfc: { primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_GROCERIES" }, ...extra,
});
const batch = (parts) => ({ v: 1, itemId: "i1", institution: "Chase", accounts: [], added: [], modified: [], removed: [], ...parts });
const typedOn = (b, accountId, amount, extra = {}) => {
  const r = addTransaction(b, { type: "expense", date: "2026-12-09", payee: "Tom Thumb", amount, accountId, cleared: false, ...extra });
  assert.ok(!r.error, r.error);
  const id = r.budget.transactions.at(-1).id;
  // addedBy is stamped at commit time in the app.
  const b2 = extra.addedBy ? { ...r.budget, transactions: r.budget.transactions.map((t) => t.id === id ? { ...t, addedBy: extra.addedBy } : t) } : r.budget;
  return { b: b2, id };
};

test("a typed entry merging with a pending charge keeps its original, then the posted version updates the bank side", () => {
  const f = fixture();
  let { b, id } = typedOn(f.b, f.card, 97.5, { addedBy: "u-mick", categoryId: f.groc });
  b = applyBankBatch(b, batch({ added: [T("pend1", 97.5, { pending: true, date: "2026-12-10" })] })).budget;
  let t = b.transactions.find((x) => x.id === id);
  assert.equal(t.bankPending, true);
  assert.equal(t.cleared, false, "pending stays uncleared");
  assert.deepEqual(t.merged.entry, { by: "u-mick", accountId: f.card, amount: 97.5, date: "2026-12-09", payee: "Tom Thumb" });
  assert.equal(t.merged.bank.pending, true);
  b = applyBankBatch(b, batch({ added: [T("post1", 103.25, { pending_transaction_id: "pend1", date: "2026-12-11" })] })).budget;
  t = b.transactions.find((x) => x.id === id);
  assert.equal(t.cleared, true);
  assert.equal(t.bankPending, false);
  assert.equal(t.amount, 103.25);
  assert.equal(t.merged.entry.amount, 97.5, "the typed amount is kept");
  assert.deepEqual({ ...t.merged.bank }, { institution: "Chase", name: "Tom Thumb", amount: 103.25, date: "2026-12-11", pending: false });
  const sides = mergeSides(b, t, (u) => (u === "u-mick" ? "Mick" : ""));
  assert.deepEqual(sides.entry.find((r) => r[0] === "Entered by"), ["Entered by", "Mick"]);
  assert.deepEqual(sides.entry.find((r) => r[0] === "Account"), ["Account", "Chase Sapphire"]);
  assert.deepEqual(sides.bank.find((r) => r[0] === "Bank"), ["Bank", "Chase Sapphire ••4242"]);
  assert.deepEqual(sides.bank.find((r) => r[0] === "Status"), ["Status", "Posted"]);
});

test("a charge the bank created alone has no Merged from; an old merge shows only the bank side", () => {
  const f = fixture();
  const b = applyBankBatch(f.b, batch({ added: [T("solo", 12)] })).budget;
  const t = findBankTx(b, "solo");
  assert.equal(t.merged, undefined);
  assert.equal(mergeSides(b, t), null);
  const old = mergeSides(b, { ...t, id: "tx-typed-long-ago" });
  assert.equal(old.old, true);
  assert.equal(old.entry, null);
});

test("wrong account: a $100 cash entry and the card's $100 charge are offered as a pair, then merge onto the card", () => {
  const f = fixture();
  let { b, id } = typedOn(f.b, f.cash, 100, { categoryId: f.groc, note: "Party food" });
  b = applyBankBatch(b, batch({ added: [T("c1", 100, { date: "2026-12-10" })] })).budget;
  const bank = findBankTx(b, "c1");
  const pairs = wrongAccountPairs(b, "2026-12-12");
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].typed.id, id);
  const alert = collectReminders(b).find((r) => r.kind === "wrongacct");
  assert.ok(alert);
  assert.equal(alert.panelOnly, true, "bell only, never a phone notice");
  const merged = mergeWrongAccount(b, id, bank.id);
  const t = merged.transactions.find((x) => x.id === id);
  assert.equal(t.accountId, f.card);
  assert.equal(t.bankId, "c1");
  assert.equal(t.cleared, true);
  assert.equal(t.categoryId, f.groc);
  assert.equal(t.note, "Party food");
  assert.equal(t.merged.entry.accountId, f.cash);
  assert.equal(merged.transactions.some((x) => x.id === bank.id), false, "the bank's own record is gone");
  assert.equal(wrongAccountPairs(merged, "2026-12-12").length, 0);
  assert.equal(findBankTx(merged, "c1").id, id, "later bank updates find the merged entry");
});

test("wrong account: Keep separate hides the pair; other amounts, far dates, cleared and reconciled entries never pair", () => {
  const f = fixture();
  let { b, id } = typedOn(f.b, f.cash, 100);
  b = typedOn(b, f.cash, 55).b;
  b = typedOn(b, f.cash, 40, { date: "2026-12-01" }).b;
  b = typedOn(b, f.cash, 30, { cleared: true }).b;
  b = applyBankBatch(b, batch({ added: [T("a", 100), T("b", 54.99), T("c", 40), T("d", 30)] })).budget;
  const pairs = wrongAccountPairs(b, "2026-12-12");
  assert.deepEqual(pairs.map((p) => p.bank.bankId), ["a"]);
  const kept = keepSeparate(b, id, pairs[0].bank.id);
  assert.equal(wrongAccountPairs(kept, "2026-12-12").length, 0);
  const rec = reconcileAccount(b, f.cash, "2026-12-12", 0, [id]);
  assert.equal(wrongAccountPairs(rec.budget || rec, "2026-12-12").length, 0);
});
