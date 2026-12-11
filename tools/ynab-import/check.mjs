// Checks a converted budget against YNAB's own numbers: account balances, every category's Available in every month
// from the start, today's Ready to Assign, and the app's money check. Returns counts, plus details for private use only.
import * as C from "../../js/calc.js";

const dollars = (mu) => Math.round(Number(mu) || 0) / 1000;
const near = (a, b) => Math.abs(a - b) < 0.005;

export function checkAgainstYnab(budget, y, { map, start, today }) {
  const balances = C.accountBalances(budget);
  const accounts = { match: 0, total: 0, off: [] };
  for (const a of y.accounts || []) {
    const kind = map.imported.get(a.id);
    if (!kind) continue;
    const want = kind === "card" ? -dollars(a.balance) : dollars(a.balance);
    const got = balances[map.nid(a.id)] || 0;
    accounts.total++;
    if (near(got, want)) accounts.match++; else accounts.off.push({ name: a.name, want, got });
  }
  const startMonth = start.slice(0, 7);
  const months = [];
  const catOff = [];
  const cardCats = new Set(budget.categories.filter((c) => c.creditCardId).map((c) => c.id));
  for (const mk of Object.keys(y.months || {}).sort()) {
    if (mk < startMonth || mk > today) continue;
    const row = { month: mk, match: 0, total: 0 };
    for (const c of y.months[mk].categories || []) {
      const id = map.mapCat(c.id);
      if (!id || id === "__rta__") continue;
      const got = C.available(budget, id, mk);
      const want = dollars(c.balance);
      row.total++;
      if (near(got, want)) row.match++;
      else catOff.push({ month: mk, name: c.name, card: cardCats.has(id), want, got });
    }
    months.push(row);
  }
  const cur = y.months?.[today];
  const rta = cur ? { want: dollars(cur.to_be_budgeted), got: C.globalFree(budget, today, today) } : null;
  const money = C.moneyCheck(budget, today);
  const ok = accounts.match === accounts.total && months.every((m) => m.match === m.total) && (!rta || near(rta.want, rta.got)) && !money;
  return { ok, accounts, months, rta, money, catOff };
}

/** Totals for the person to look over before loading (never printed in a public log). */
export function previewTotals(budget) {
  const open = budget.transactions.filter((t) => t.subtype === "starting_balance");
  const cards = new Set(budget.creditCards.map((c) => c.id));
  const cash = open.filter((t) => !cards.has(t.accountId)).reduce((s, t) => s + (t.type === "income" ? t.amount : -t.amount), 0);
  const owed = open.filter((t) => cards.has(t.accountId)).reduce((s, t) => s + t.amount, 0);
  const firstMonth = Object.keys(budget.monthlyBudgets).sort()[0];
  const carried = Object.values(budget.monthlyBudgets[firstMonth] || {}).reduce((s, v) => s + v, 0);
  return {
    bankAccounts: budget.accounts.length, cards: budget.creditCards.length,
    categories: budget.categories.length, groups: budget.categoryGroups.length,
    transactions: budget.transactions.length - open.length, payees: budget.payees.length,
    startingCash: Math.round(cash * 100) / 100, startingCardDebt: Math.round(owed * 100) / 100,
    startingInCategories: Math.round(carried * 100) / 100,
  };
}
