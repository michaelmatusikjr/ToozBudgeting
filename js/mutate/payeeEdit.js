// A payee changed on a saved transaction: does its old name merge?
import { displayName, merchantWords, namesClose, originalsForCanonical, payeeDirectory, payeeSuggestedCategory, payeeUseCount } from "../payees.js";
import { fixApostropheCaps } from "../util.js";
import { setCanonical } from "./categories.js";

const nameOf = (tx) => tx.originalPayee || tx.payee || "";
const looksRaw = (name) => /\d{3}|[*#]/.test(name);
const namesNoOne = (name) => name === "Bank Transaction" || !merchantWords(name).length;

// `merged`: typed by hand, then matched. A name unlike the bank's was picked for that one.
const fromOutside = (tx) => !!tx.fromFile || (!!tx.bankName && !tx.merged && namesClose(nameOf(tx), tx.bankName));

/** how: "merge" a bank's name, "ask" when it is a payee used on others (maybe just the wrong store), or "one". */
export function payeeEdit(budget, tx, to) {
  const name = nameOf(tx);
  const from = displayName(budget, name);
  if (!from || !to || from === to) return { how: "one", from, others: 0 };
  const others = payeeUseCount(budget, from, tx.id);
  const outside = fromOutside(tx) && !namesNoOne(name);
  const asIs = from === fixApostropheCaps(name);
  const typedToo = () => (budget.payees || []).some((p) => p.name === name && p.added)
    || (budget.transactions || []).some((t) => t.id !== tx.id && nameOf(t) === name && !fromOutside(t));
  if (outside && asIs && (looksRaw(name) || !typedToo())) return { how: "merge", from, others };
  if (others) return { how: "ask", from, others };
  return { how: outside || (looksRaw(name) && !namesNoOne(name)) ? "merge" : "one", from, others };
}

/** After the save: every name shown as the old payee shows `to`. A bank's name stays on the transaction, or the merge would not list it. */
export function mergeEditedPayee(before, after, txId, to) {
  const old = before.transactions.find((t) => t.id === txId);
  const name = nameOf(old);
  const names = originalsForCanonical(before, displayName(before, name));
  const keep = fromOutside(old) || looksRaw(name);
  const has = new Set((after.payees || []).map((p) => p.name));
  const b = {
    ...after,
    payees: [...(after.payees || []), ...(before.payees || []).filter((p) => names.includes(p.name) && !has.has(p.name))],
    transactions: keep ? after.transactions.map((t) => t.id === txId ? { ...t, payee: name, originalPayee: name } : t) : after.transactions,
  };
  const out = setCanonical(b, names, to);
  // Joining a payee takes its category.
  const cat = payeeSuggestedCategory(after, to), joins = payeeDirectory(before).includes(to);
  return { ...out, payees: out.payees.map((p) => names.includes(p.name) ? { ...p, suggestedCategoryId: joins ? cat : p.suggestedCategoryId || cat } : p) };
}
