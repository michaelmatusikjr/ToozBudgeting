// A payee changed on a saved transaction: the old name merges into the new one and is listed under it.
import test from "node:test";
import assert from "node:assert/strict";
import { addPayee, addTransaction, deleteTransactions, mergeEditedPayee, payeeEdit, replaceTransaction, setCanonical, unmergeOriginal } from "../js/mutate.js";
import { combinedList } from "../js/views/payees/resets.js";
import { displayName, originalsForCanonical, payeeSuggestedCategory } from "../js/payees.js";
import { applyBankBatch } from "../js/bankmap.js";

const RAW = "ACME TREAS 456 XXAB PENSN ***********9900", NEW = "Acme Treas 456 Xxab Pensn", TO = "Acme Pension";
const blank = () => ({
  id: "b", accounts: [{ id: "a", name: "Chk", type: "checking" }], creditCards: [], categoryGroups: [], monthlyBudgets: {}, payees: [], transactions: [],
  categories: [{ id: "food", name: "Food", groupId: "g" }, { id: "fun", name: "Fun", groupId: "g" }], bankLinks: { cutover: "2026-11-01", accounts: { pa: { target: "a", name: "Chk" } } },
});
const buy = (b, id, payee, more = {}) => addTransaction(b, { id, date: "2026-12-20", payee, amount: 5, accountId: "a", categoryId: "food", ...more }).budget;
const withOld = () => setCanonical(buy(blank(), "o1", RAW), [RAW], TO);
const row = (id, o = {}) => ({ transaction_id: id, account_id: "pa", date: "2026-12-28", amount: 9, name: "ACME TREAS 456 XXAB PENSN", pending: false, ...o });
const sync = (b, o) => applyBankBatch(b, { itemId: "i", institution: "Bank", accounts: [], added: [], modified: [], removed: [], ...o }, { today: "2026-12-30" }).budget;
const find = (b, id) => b.transactions.find((t) => t.id === id);
/** What saving the edit does; `all` answers the question. */
function edit(b, id, to, { all = false, ...form } = {}) {
  const t = find(b, id);
  const { how } = payeeEdit(b, t, to);
  const res = replaceTransaction(b, id, { date: t.date, amount: Math.abs(t.amount), accountId: t.accountId, categoryId: t.categoryId || "food", type: "expense", payee: to, ...form });
  assert.ok(!res.error);
  return { how, b: how === "merge" || (how === "ask" && all) ? mergeEditedPayee(b, res.budget, id, to) : res.budget };
}
const shows = (b, id) => displayName(b, find(b, id).originalPayee);
const listed = (b, name) => originalsForCanonical(b, name).filter((n) => n !== name).sort();
const last = (b) => b.transactions.at(-1).id;

test("a bank's name merges into the payee and is listed with the names already there", () => {
  let b = sync(withOld(), { added: [row("p1")] });
  const id = last(b);
  const r = edit(b, id, TO);
  assert.equal(r.how, "merge");
  assert.deepEqual(listed(r.b, TO), [RAW, NEW].sort());
  assert.deepEqual(combinedList(r.b), [{ name: TO, originals: [RAW, NEW].sort() }]);
  assert.equal(find(r.b, id).bankName, NEW);
  b = sync(r.b, { added: [row("p9", { date: "2026-12-29", amount: 20 })] });
  assert.equal(shows(b, last(b)), TO, "the next one arrives merged");
});

test("editing something else later keeps the bank's name listed", () => {
  let b = sync(withOld(), { added: [row("p1")] });
  const id = last(b);
  b = edit(b, id, TO).b;
  b = edit(b, id, TO, { note: "a note", categoryId: "fun" }).b;
  assert.equal(find(b, id).note, "a note");
  assert.equal(shows(b, id), TO);
  assert.deepEqual(listed(b, TO), [RAW, NEW].sort());
  b = sync(b, { added: [row("p9", { date: "2026-12-29", amount: 20 })] });
  assert.equal(shows(b, last(b)), TO);
});

test("the merge outlives a pending charge the bank drops and sends again", () => {
  let b = sync(withOld(), { added: [row("p1", { pending: true })] });
  b = edit(b, last(b), TO).b;
  b = sync(b, { removed: [{ transaction_id: "p1" }] });
  assert.equal(b.transactions.length, 1);
  b = sync(b, { added: [row("p2")] });
  assert.equal(shows(b, last(b)), TO);
  assert.deepEqual(listed(b, TO), [RAW, NEW].sort());
});

test("the bank changing its name for a purchase keeps the payee picked for it, and still updates an untouched one", () => {
  const more = { modified: [row("p1", { pending: true, name: "ACME TREAS 456 XXAB PENSN PPD" })] };
  const b = sync(withOld(), { added: [row("p1", { pending: true })] });
  const mine = sync(edit(b, last(b), TO).b, more);
  assert.equal(shows(mine, last(b)), TO);
  assert.ok(listed(mine, TO).includes(NEW));
  const untouched = sync(b, more);
  assert.equal(shows(untouched, last(b)), `${NEW} Ppd`);
});

test("a name from a file merges and stays listed", () => {
  const r = edit(buy(withOld(), "f1", NEW, { fromFile: true }), "f1", TO);
  assert.equal(r.how, "merge");
  assert.deepEqual(listed(r.b, TO), [RAW, NEW].sort());
  assert.equal(shows(buy(r.b, "f2", NEW, { fromFile: true }), "f2"), TO);
});

test("an older entry with no mark, under a name only a bank writes, merges when alone and asks when others have it", () => {
  let b = buy(withOld(), "y1", NEW);
  assert.equal(edit(b, "y1", TO).how, "merge");
  assert.deepEqual(listed(edit(b, "y1", TO).b, TO), [RAW, NEW].sort());
  b = buy(b, "y2", NEW);
  const r = edit(b, "y1", TO, { all: true });
  assert.equal(r.how, "ask");
  assert.deepEqual(["y1", "y2"].map((id) => shows(r.b, id)), [TO, TO]);
  assert.deepEqual(listed(r.b, TO), [RAW, NEW].sort());
});

test("a typed store picked by mistake doesn't merge", () => {
  let b = buy(buy(blank(), "a1", "Corner Market"), "a2", "Book Nook");
  let r = edit(b, "a1", "Book Nook");
  assert.equal(r.how, "one");
  assert.deepEqual(listed(r.b, "Book Nook"), []);
  assert.equal(shows(buy(r.b, "a3", "Corner Market"), "a3"), "Corner Market");
  b = buy(b, "a3", "Corner Market");
  r = edit(b, "a1", "Book Nook");
  assert.equal(r.how, "ask");
  assert.deepEqual(["a1", "a3"].map((id) => shows(r.b, id)), ["Book Nook", "Corner Market"]);
});

test("a bank purchase at a payee used on others asks first, and just this one leaves the rest alone", () => {
  let b = sync(withOld(), { added: [row("p1")] });
  const id = last(b);
  b = edit(b, id, TO).b;
  const r = edit(b, id, "Book Nook");
  assert.equal(r.how, "ask");
  assert.equal(shows(r.b, id), "Book Nook");
  assert.equal(shows(r.b, "o1"), TO);
  assert.deepEqual(listed(r.b, "Book Nook"), []);
  assert.equal(find(r.b, id).bankName, NEW);
  const all = edit(b, id, "Book Nook", { all: true }).b;
  assert.deepEqual(["o1", id].map((x) => shows(all, x)), ["Book Nook", "Book Nook"]);
  // A second change of mind is about a name the person chose, not the bank's.
  const typed = buy(r.b, "n1", "Book Nook");
  assert.equal(payeeEdit(typed, find(typed, id), "Corner Market").how, "ask");
  // A typed entry the bank matched has a typed name.
  assert.equal(payeeEdit(typed, { ...find(typed, "n1"), bankName: "Book Nook", merged: {} }, "Corner Market").how, "ask");
});

test("a bank line that names no one stays with its one transaction", () => {
  const r = edit(buy(blank(), "f1", "Mobile Deposit", { fromFile: true }), "f1", "Aunt May");
  assert.equal(r.how, "one");
  assert.equal(shows(buy(r.b, "f2", "Mobile Deposit", { fromFile: true }), "f2"), "Mobile Deposit");
});

test("unmerging one name lets go of that name only", () => {
  let b = sync(withOld(), { added: [row("p1")] });
  const id = last(b);
  b = unmergeOriginal(edit(b, id, TO).b, NEW);
  assert.equal(shows(b, id), NEW);
  assert.equal(shows(b, "o1"), TO);
  assert.deepEqual(listed(b, TO), [RAW]);
  b = deleteTransactions(b, [id]);
  assert.ok(!b.payees.some((p) => p.name === NEW));
});

test("joining a payee takes its category; a new name keeps the old one's", () => {
  let b = buy(blank(), "a1", TO, { categoryId: "fun" });
  b = buy(buy(b, "a2", TO, { categoryId: "fun" }), "f1", NEW, { fromFile: true });
  assert.equal(payeeSuggestedCategory(edit(b, "f1", TO).b, TO), "fun");
  b = edit(b, "f1", "Pension Office").b;
  assert.equal(payeeSuggestedCategory(b, "Pension Office"), "food");
});

test("one name saved twice by two phones shows the merged one, whichever comes last", () => {
  const recs = [{ id: "1", name: NEW, canonicalName: TO }, { id: "2", name: NEW, canonicalName: NEW }];
  for (const payees of [recs, [...recs].reverse()]) assert.equal(displayName({ payees }, NEW), TO);
});

test("a payee with only merged names left can be added back", () => {
  let b = edit(buy(blank(), "f1", NEW, { fromFile: true }), "f1", TO).b;
  b = deleteTransactions(b, ["f1"]);
  const res = addPayee(b, TO.toLowerCase());
  assert.equal(res.name, TO);
  assert.ok(res.budget.payees.some((p) => p.added && displayName(res.budget, p.name) === TO));
});

test("editing a pending bank transaction keeps it pending", () => {
  let b = buy(blank(), "t1", "Shop");
  b.transactions[0] = { ...b.transactions[0], bankId: "x1", bankPending: true, bankName: "Shop" };
  const tx = replaceTransaction(b, "t1", { id: "t1", date: "2026-12-15", payee: "Shop", amount: 6, accountId: "a", note: "hi" }).budget.transactions[0];
  assert.deepEqual([tx.bankPending, tx.bankId, tx.amount], [true, "x1", 6]);
});
