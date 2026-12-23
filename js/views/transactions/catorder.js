// The order of a category dropdown: this payee's usual categories, then the most used overall. Pure.
import { isPayFrom, makePayFrom, RTA } from "../../util.js";
import { displayName } from "../../payees.js";
import { looksLikeCardPayment } from "../../bankmap.js";

const payeeKey = (budget, name) => String(displayName(budget, String(name || "").trim()) || "").trim().toLowerCase();

// A guess nobody confirmed teaches nothing.
function usedCategories(tx) {
  if (tx.subtype === "starting_balance" || tx.type === "transfer" || tx.categoryConfirmed === false) return [];
  if (tx.splits) return tx.splits.map((s) => s.categoryId);
  if (tx.type === "income") return [RTA];
  if (tx.type === "payment" && tx.paymentFromAccountId) return [makePayFrom(tx.paymentFromAccountId)];
  return [tx.categoryId];
}

export function categoryUsage(budget) {
  const overall = new Map();
  const byPayee = new Map();
  const add = (map, id) => map.set(id, (map.get(id) || 0) + 1);
  for (const tx of budget.transactions || []) {
    const ids = usedCategories(tx).filter(Boolean);
    if (!ids.length) continue;
    const key = payeeKey(budget, tx.originalPayee || tx.payee);
    if (key && !byPayee.has(key)) byPayee.set(key, new Map());
    for (const id of ids) {
      add(overall, id);
      if (key) add(byPayee.get(key), id);
    }
  }
  return { overall, byPayee };
}

export function seemsCardPayment(tx) {
  if (!tx) return false;
  if (tx.type === "payment" || isPayFrom(tx.categoryId)) return true;
  return looksLikeCardPayment({ name: [tx.bankName, tx.originalPayee, tx.payee].filter(Boolean).join(" ") });
}

// Card payment choices move first or last as one block. `find` keeps the category group searchable.
export function orderCategoryOptions(budget, options, { payee = "", cardPayment = false, available = {}, usage } = {}) {
  const { overall, byPayee } = usage || categoryUsage(budget);
  const mine = byPayee.get(payeeKey(budget, payee)) || new Map();
  const cardCats = new Set((budget.categories || []).filter((c) => c.creditCardId).map((c) => c.id));
  const isPay = (o) => isPayFrom(o.value) || cardCats.has(o.value);
  const count = (map, o) => map.get(o.value) || 0;
  const rank = (a, b) => count(mine, b) - count(mine, a) || count(overall, b) - count(overall, a)
    || (Number(available[b.value]) || 0) - (Number(available[a.value]) || 0);
  const section = (list, label) => [...list].sort(rank).map((o) => ({ ...o, group: label, find: o.group || "" }));

  const real = options.filter((o) => o.value);
  const spending = real.filter((o) => !isPay(o));
  const payments = section(real.filter(isPay), "Card payments");
  const usual = section(spending.filter((o) => count(mine, o)), `Used for ${String(payee).trim()}`);
  const rest = section(spending.filter((o) => !count(mine, o)), usual.length || (cardPayment && payments.length) ? "Everything else" : "Most used");
  const none = options.filter((o) => !o.value);
  return cardPayment ? [...payments, ...usual, ...rest, ...none] : [...usual, ...rest, ...payments, ...none];
}
