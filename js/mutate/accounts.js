// Budget mutations: accounts, and category goal settings.
import { uid, toTitleCase, monthKey, todayKey, ccPayCat, round2, RTA } from "../util.js";
import { touch } from "./assign.js";
import { goalFor, withGoalFrom } from "../goalhistory.js";
import { accountBalances, available } from "../calc.js";
import { archiveCategory, rolloverFrom } from "./categories.js";

export const ARCHIVE_RE = /^\(\d{8}\) /;
export function dateStamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}
export function uniqueName(base, names) {
  const taken = new Set(names.map((n) => n.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let i = 2;
  while (taken.has(`${base} (${i})`.toLowerCase())) i++;
  return `${base} (${i})`;
}

export function archiveAccount(budget, id, card) {
  const listKey = card ? "creditCards" : "accounts";
  const list = budget[listKey];
  const item = list.find((a) => a.id === id);
  if (!item) return budget;
  if (!item.archived) {
    const base = `(${dateStamp()}) ${item.name}`;
    const name = uniqueName(base, list.filter((a) => a.id !== id).map((a) => a.name));
    const next = touch(budget, { [listKey]: list.map((a) => a.id === id ? { ...a, archived: true, name } : a) });
    const pay = card && ccPayCat(next, id);
    // Its payment category goes too, unless it still holds what the card owes or is short itself.
    const spare = pay && !pay.archived && (accountBalances(next)[id] || 0) < 0.005 && available(next, pay.id, monthKey()) > -0.005;
    return spare ? archiveCategory(next, pay.id) : next;
  }
  const stripped = item.name.replace(ARCHIVE_RE, "");
  const name = uniqueName(stripped, list.filter((a) => a.id !== id).map((a) => a.name));
  const next = touch(budget, { [listKey]: list.map((a) => a.id === id ? { ...a, archived: false, name } : a) });
  const pay = card && ccPayCat(next, id);
  return pay?.archived ? archiveCategory(next, pay.id) : next;
}

export function renameAccount(budget, id, card, name) {
  const listKey = card ? "creditCards" : "accounts";
  const titled = toTitleCase(name.trim());
  return touch(budget, { [listKey]: budget[listKey].map((a) => a.id === id ? { ...a, name: titled } : a) });
}

export function addAccount(budget, { name, type, balance }) {
  const titled = toTitleCase(name.trim());
  const id = uid();
  const today = todayKey();
  const bal = round2(balance || 0);
  // An overdrawn opening balance is money out of Ready to Assign, not income.
  const tx = {
    id: uid(), date: today, payee: "Starting Balance", originalPayee: "Starting Balance",
    note: "", subtype: "starting_balance", accountId: id, reconciled: true,
    ...(bal < 0 ? { type: "expense", categoryId: RTA, amount: -bal } : { type: "income", categoryId: null, amount: bal }),
  };
  return touch(budget, {
    accounts: [...budget.accounts, { id, name: titled, type: type || "checking", balance: 0, archived: false }],
    transactions: [...budget.transactions, tx],
  });
}

export function addCreditCard(budget, { name, balance }) {
  const titled = toTitleCase(name.trim());
  const id = uid();
  const today = todayKey();
  const bal = round2(balance || 0); // below zero: the card owes them
  let groups = budget.categoryGroups;
  let grp = groups.find((g) => g.name === "Credit Card Payments");
  if (!grp) { grp = { id: uid(), name: "Credit Card Payments" }; groups = [...groups, grp]; }
  const cat = { id: uid(), groupId: grp.id, name: `${titled} Payment`, creditCardId: id, rollover: "rollover", archived: false };
  const tx = {
    id: uid(), date: today, payee: "Starting Balance", originalPayee: "Starting Balance",
    note: "", type: "expense", subtype: "starting_balance", accountId: id, categoryId: null, amount: bal, reconciled: true,
  };
  return touch(budget, {
    creditCards: [...budget.creditCards, { id, name: titled, balance: 0, archived: false }],
    categoryGroups: groups,
    categories: [...budget.categories, cat],
    transactions: [...budget.transactions, tx],
  });
}

/** Anything but its own starting balance: a transaction, a transfer's other side, or a payment or split line charged to its payment category. */
export function hasHistory(budget, id) {
  const cat = ccPayCat(budget, id);
  return (budget.transactions || []).some((t) => (t.accountId === id && t.subtype !== "starting_balance")
    || t.transferAccountId === id || t.paymentFromAccountId === id
    || (cat && (t.categoryId === cat.id || (t.splits || []).some((sp) => sp.categoryId === cat.id))));
}

/** Only an account with no history: past months are built on the rest (Mick, Dec 29: "Archive only"). */
export function deleteAccount(budget, id, card) {
  if (hasHistory(budget, id)) return budget;
  const cat = card ? ccPayCat(budget, id) : null;
  if (card) {
    // Money assigned to the card's payment category goes back to Ready to Assign.
    const mb = {};
    for (const [mk, row] of Object.entries(budget.monthlyBudgets || {})) {
      const { [cat?.id]: _gone, ...rest } = row || {};
      mb[mk] = cat ? rest : row;
    }
    return touch(budget, {
      monthlyBudgets: mb,
      creditCards: budget.creditCards.filter((c) => c.id !== id),
      categories: cat ? budget.categories.filter((c) => c.id !== cat.id) : budget.categories,
      transactions: budget.transactions.filter((t) => t.accountId !== id),
    });
  }
  return touch(budget, {
    accounts: budget.accounts.filter((a) => a.id !== id),
    transactions: budget.transactions.filter((t) => t.accountId !== id),
  });
}

export function setCategory(budget, cat) {
  return touch(budget, { categories: budget.categories.map((c) => c.id === cat.id ? cat : c) });
}

export function expiredDateGoals(budget, today = monthKey()) {
  return (budget.categories || []).filter((c) => {
    const g = goalFor(c, today);
    return g?.type === "date" && g.targetDate && g.targetDate < today && !c.archived;
  });
}

export function validateNewDateGoal({ date, amount, todayMonth }) {
  if (!date) return "Please select a target date.";
  if (!amount || amount <= 0) return "Please enter a target amount.";
  if (date <= todayMonth) return "Target date must be in the future.";
  return "";
}

export function applyExpiredGoalResolutions(budget, resolutions) {
  let next = budget;
  for (const [id, res] of Object.entries(resolutions || {})) {
    if (!res) continue;
    const cat = (next.categories || []).find((c) => c.id === id);
    if (!cat) continue;
    const mk = monthKey();
    if (res === "remove") next = setCategory(next, { ...withGoalFrom(cat, mk, null), ...rolloverFrom(cat, mk, { rollover: "rollover" }) });
    else next = setCategory(next, withGoalFrom(cat, mk, { type: "date", target: Number(res.amount), targetDate: res.date }));
  }
  return next;
}
