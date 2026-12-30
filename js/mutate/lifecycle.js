// Budget mutations: closing accounts, new budgets and the setup wizard.
import { uid, toTitleCase, monthKey, todayKey, round2, deepClone, RTA } from "../util.js";
import { accountBalances, available } from "../calc.js";
import { logMove, stamp, touch } from "./assign.js";
import { archiveAccount } from "./accounts.js";
import { goalFor } from "../goalhistory.js";

export function zeroAccountByUnassign(budget, accountId, month, pulls) {
  let mb = deepClone(budget.monthlyBudgets || {});
  const entries = [];
  for (const p of pulls) {
    if (!(p.amount > 0)) continue;
    mb[month] = { ...(mb[month] || {}) };
    mb[month][p.id] = round2((mb[month][p.id] || 0) - p.amount);
    entries.push({ from: p.id, to: "rta", amount: p.amount });
  }
  const bal = round2(accountBalances(budget)[accountId] || 0);
  const tx = {
    id: uid(), date: todayKey(), payee: "Balance Adjustment", originalPayee: "Balance Adjustment",
    note: "Closed into the budget", type: "adjustment", accountId, amount: round2(-bal), reconciled: true,
  };
  return touch(budget, {
    monthlyBudgets: mb,
    transactions: [...(budget.transactions || []), tx],
    moneyMoveLog: logMove(budget, { type: "close", month, entries }),
  });
}

/** Takes what is picked out of Ready to Assign and the categories, and the same amount off a bank account. */
export function closeAccountBalance(budget, { accountId, action, selections, absBalance }) {
  const todayMk = monthKey();
  let mb = budget.monthlyBudgets || {};
  const entries = [];
  let selected = 0;
  let room = round2(Math.abs(absBalance) || 0);
  for (const sel of selections || []) {
    let amt = round2(sel.amount);
    if (!(amt > 0.004) || room < 0.005) continue;
    if (amt > room) amt = room;
    const cut = String(sel.key).indexOf(":");
    if (cut < 0 && sel.key !== "rta") continue;
    if (cut > 0) {
      const mk = sel.key.slice(0, cut);
      const catId = sel.key.slice(cut + 1);
      // Never more than the category holds, which includes money from earlier months.
      amt = Math.min(amt, round2(available({ ...budget, monthlyBudgets: mb }, catId, mk)));
      if (!(amt > 0.004)) continue;
      mb = { ...mb, [mk]: { ...mb[mk], [catId]: round2((mb[mk]?.[catId] || 0) - amt) } };
      entries.push({ from: catId, to: "rta", amount: amt, ...(mk === todayMk ? {} : { fromMonth: mk }) });
    }
    selected = round2(selected + amt);
    room = round2(room - amt);
  }
  const covered = Math.abs(absBalance) - selected < 0.005;
  const amountToRemove = round2(covered ? Math.abs(absBalance) : selected);
  if (!(amountToRemove > 0.004)) return { budget, covered: false, remaining: round2(Math.abs(absBalance)) };
  const label = action === "delete" ? "Delete" : "Archive";
  const tx = {
    id: uid(), date: `${todayMk}-01`, payee: `${label} Adjustment`, originalPayee: `${label} Adjustment`,
    note: `Account ${label.toLowerCase()}d`, type: "adjustment", accountId, amount: round2(-amountToRemove), reconciled: true,
  };
  let next = touch(budget, {
    monthlyBudgets: mb,
    transactions: [...(budget.transactions || []), tx],
    moneyMoveLog: entries.length ? logMove(budget, { type: "close", month: todayMk, entries }) : budget.moneyMoveLog,
  });
  if (covered) next = finishAccountClose(next, accountId, action, false);
  return { budget: next, covered, remaining: round2(Math.max(0, Math.abs(absBalance) - selected)) };
}

export function finishAccountClose(budget, accountId, action, card) {
  if (action === "delete" && !card) {
    return touch(budget, { accounts: (budget.accounts || []).filter((a) => a.id !== accountId) });
  }
  return archiveAccount(budget, accountId, !!card);
}

export function freshBudgetShell(name, ownerId) {
  return {
    id: uid(), name: name || "My Budget", createdAt: stamp(), archived: false, ownerId: ownerId || null,
    accounts: [], creditCards: [], categoryGroups: [], categories: [],
    monthlyBudgets: {}, transactions: [], payees: [], incomeFromLedger: true, inflowAdjust: {},
    mergeExcludeWords: ["TST*"], pendingDuplicates: [], rejectedMerges: [],
    moneyMoveLog: [], categoryNotes: {}, csvMappings: {}, reminders: [],
  };
}

export function finishWizard({ name, accounts, creditCards, groups, categories, ownerId }) {
  const today = todayKey();
  const accs = accounts.map((a) => ({ id: a.id || uid(), name: toTitleCase(a.name.trim()), type: a.type || "checking", balance: 0, archived: false, _seed: round2(a.balance || 0) }));
  const cards = creditCards.map((c) => ({ id: c.id || uid(), name: toTitleCase(c.name.trim()), balance: 0, archived: false, _seed: round2(Math.abs(c.balance || 0)) }));
  const ccGrpId = uid();
  const ccGroup = { id: ccGrpId, name: "Credit Card Payments" };
  const ccCats = cards.map((cc) => ({ id: uid(), groupId: ccGrpId, name: `${cc.name} Payment`, creditCardId: cc.id, rollover: "rollover", archived: false }));
  const startTx = accs.map((a) => ({
    id: uid(), date: today, payee: "Starting Balance", originalPayee: "Starting Balance",
    note: "", subtype: "starting_balance", accountId: a.id, reconciled: true,
    ...(a._seed < 0 ? { type: "expense", categoryId: RTA, amount: -a._seed } : { type: "income", categoryId: null, amount: a._seed }),
  }));
  const ccTx = cards.map((cc) => ({
    id: uid(), date: today, payee: "Starting Balance", originalPayee: "Starting Balance",
    note: "", type: "expense", subtype: "starting_balance", accountId: cc.id, categoryId: null, amount: cc._seed, reconciled: true,
  }));
  const budget = {
    ...freshBudgetShell(name, ownerId),
    accounts: accs.map(({ _seed, ...a }) => a),
    creditCards: cards.map(({ _seed, ...c }) => c),
    categoryGroups: [...groups, ...(cards.length ? [ccGroup] : [])],
    categories: [...categories.map((c) => ({ ...c, rollover: c.rollover || "rollover", archived: false })), ...ccCats],
    monthlyBudgets: {},
    transactions: [...startTx, ...ccTx],
    firstSteps: true,
  };
  return budget;
}

export function copyCategories(from) {
  const idMap = {};
  const groups = (from.categoryGroups || []).filter((g) => g.name !== "Credit Card Payments").map((g) => {
    const id = uid(); idMap[g.id] = id; return { id, name: g.name };
  });
  const categories = (from.categories || []).filter((c) => !c.creditCardId && !c.archived).map((c) => ({
    id: uid(), groupId: idMap[c.groupId] || groups[0]?.id, name: c.name,
    rollover: c.rollover || "rollover", rolloverMax: c.rolloverMax, goal: goalFor(c, monthKey()) ? { ...goalFor(c, monthKey()) } : undefined, notes: c.notes,
  })).filter((c) => c.groupId);
  return { groups, categories };
}
