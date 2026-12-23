// Turns YNAB API data into one ToozBudgeting budget that starts on a given month: one Starting Balance per account the
// day before, every transaction from then on, and each category's money at the start as that previous month's assignment.
import { RTA } from "../../js/util.js";

const dollars = (mu) => Math.round(Number(mu) || 0) / 1000;
const prevDay = (d) => new Date(Date.parse(d + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
const prevMonthKey = (mk) => prevDay(mk + "-01").slice(0, 7);
const CARD_TYPES = new Set(["creditCard", "lineOfCredit"]);
const BANK_TYPES = { checking: "checking", savings: "savings", cash: "cash" };

/**
 * y: { plan: { id, name }, accounts, categoryGroups, transactions, months: { "YYYY-MM": monthDetail } } as YNAB returns them
 * (amounts in milliunits). opts: { start: "YYYY-MM-01", prefix, name, now }.
 * New ids carry `prefix`, so the budget never shares a record id with an earlier import (the server refuses moving
 * a record between live budgets).
 */
export function convertYnab(y, { start, prefix, name, now = new Date().toISOString() }) {
  if (!/^\d{4}-\d{2}-01$/.test(start || "")) throw new Error("start must be the first of a month (YYYY-MM-01)");
  const nid = (id) => (id ? prefix + id : null);
  const startMonth = start.slice(0, 7);
  const openDay = prevDay(start);
  const stats = { skippedTx: 0, splitTransfers: 0, loanAccounts: 0, deletedCatMoney: 0, hiddenSkipped: 0, hiddenKept: 0 };

  const live = (y.transactions || []).filter((t) => !t.deleted && t.date >= start);
  const txByAcct = new Map();
  for (const t of live) txByAcct.set(t.account_id, (txByAcct.get(t.account_id) || 0) + (Number(t.amount) || 0));

  // On-budget accounts only; a closed one comes along when it still had money or has activity after the start.
  const accounts = []; const creditCards = []; const opening = new Map(); const imported = new Map();
  for (const a of y.accounts || []) {
    if (a.deleted || !a.on_budget) continue;
    const open = (Number(a.balance) || 0) - (txByAcct.get(a.id) || 0);
    if (a.closed && !open && !txByAcct.has(a.id)) continue;
    const card = CARD_TYPES.has(a.type);
    if (!card && !BANK_TYPES[a.type]) stats.loanAccounts++;
    imported.set(a.id, card ? "card" : "bank");
    opening.set(a.id, open);
    if (card) creditCards.push({ id: nid(a.id), name: a.name, balance: 0, archived: false, ...(a.closed ? { closed: true } : {}) });
    else accounts.push({ id: nid(a.id), name: a.name, type: BANK_TYPES[a.type] || "checking", balance: 0, archived: false, closed: !!a.closed });
  }
  const isCard = (id) => imported.get(id) === "card";

  // Categories. YNAB's internal group holds Ready to Assign and Uncategorized. Hidden ones stay out (Mickey doesn't want
  // them in ToozBudgeting), unless one still holds money or has a transaction from the start on: those go to "Hidden Categories",
  // so the budget still matches YNAB. A group left with no categories stays out too.
  const usedCats = new Set();
  for (const t of live) { usedCats.add(t.category_id); for (const s of t.subtransactions || []) if (!s.deleted) usedCats.add(s.category_id); }
  for (const [mk, m] of Object.entries(y.months || {})) {
    if (mk < startMonth) continue;
    for (const c of m.categories || []) if (Number(c.balance) || Number(c.budgeted) || Number(c.activity)) usedCats.add(c.id);
  }
  let rtaId = null;
  const groups = []; const categories = []; const catIds = new Set();
  const cardByName = new Map();
  for (const a of y.accounts || []) if (imported.get(a.id) === "card") cardByName.set(a.name, a.id);
  const payCatOfCard = new Map();
  let hiddenGroup = null;
  let sort = 0;
  for (const g of y.categoryGroups || []) {
    if (g.deleted) continue;
    if (g.name === "Internal Master Category") {
      for (const c of g.categories || []) if (/^Inflow/i.test(c.name) || /ready to assign/i.test(c.name)) rtaId = c.id;
      continue;
    }
    const gid = nid(g.id);
    const group = { id: gid, name: g.name, sort: groups.length };
    let inGroup = 0;
    for (const c of g.categories || []) {
      if (c.deleted) continue;
      const hidden = !!(c.hidden || g.hidden);
      const cardOf = g.name === "Credit Card Payments" ? cardByName.get(c.name) : null;
      if (hidden && !usedCats.has(c.id) && !cardOf) { stats.hiddenSkipped++; continue; }
      let groupId = gid;
      if (hidden && !cardOf) {
        stats.hiddenKept++;
        if (!hiddenGroup) hiddenGroup = { id: prefix + "hidden-group", name: "Hidden Categories", sort: -1 };
        groupId = hiddenGroup.id;
      } else inGroup++;
      const cat = { id: nid(c.id), groupId, name: c.name, rollover: "rollover", archived: false, sort: sort++ };
      const cardId = cardOf;
      if (cardId && !payCatOfCard.has(cardId)) { cat.creditCardId = nid(cardId); payCatOfCard.set(cardId, cat.id); }
      // Monthly targets only: a dated goal changes how ToozBudgeting rolls money over, and YNAB doesn't.
      if ((c.goal_type === "MF" || c.goal_type === "NEED") && c.goal_target) cat.goal = { type: "monthly", target: dollars(c.goal_target) };
      categories.push(cat);
      catIds.add(c.id);
    }
    if (inGroup || g.name === "Credit Card Payments") groups.push({ ...group, sort: groups.length });
  }
  if (hiddenGroup) { hiddenGroup.sort = groups.length; groups.push(hiddenGroup); }
  const mapCat = (id) => (!id ? null : id === rtaId ? RTA : catIds.has(id) ? nid(id) : null);

  // Starting balances, the day before the start.
  const transactions = [];
  for (const [aid, mu] of opening) {
    if (!mu) continue;
    const amt = dollars(mu);
    const base = { id: nid("open-" + aid), date: openDay, payee: "Starting Balance", originalPayee: "Starting Balance", note: "",
      subtype: "starting_balance", accountId: nid(aid), reconciled: true, cleared: true };
    // A card owes the negative of YNAB's balance; an overdrawn bank account is money out of Ready to Assign.
    if (isCard(aid)) transactions.push({ ...base, type: "expense", categoryId: null, amount: -amt });
    else transactions.push(amt < 0 ? { ...base, type: "expense", categoryId: RTA, amount: -amt } : { ...base, type: "income", categoryId: null, amount: amt });
  }

  const topIds = new Set(live.map((t) => t.id));
  const payees = new Map();
  for (const t of live) {
    if (!imported.has(t.account_id)) { stats.skippedTx++; continue; }
    const amt = dollars(t.amount);
    const payee = t.payee_name || "";
    if (payee && !payees.has(payee)) payees.set(payee, { id: nid("payee-" + (t.payee_id || payees.size)), name: payee });
    const tx = {
      id: nid(t.id), date: t.date, payee, originalPayee: payee, note: t.memo || "", accountId: nid(t.account_id),
      reconciled: t.cleared === "reconciled", cleared: t.cleared === "reconciled" || t.cleared === "cleared", categoryConfirmed: true,
    };
    const other = t.transfer_account_id;
    const partner = t.transfer_transaction_id;
    const subs = (t.subtransactions || []).filter((s) => !s.deleted);
    if (other && imported.has(other) && !subs.length) {
      const partnerTop = partner && topIds.has(partner);
      if (!partnerTop) stats.splitTransfers++;
      const pay = payCatOfCard.get(other);
      if (!isCard(t.account_id) && isCard(other) && amt < 0 && pay && partnerTop) {
        transactions.push({ ...tx, type: "payment", amount: -amt, categoryId: pay, paymentLinkStatus: "linked", paymentLinkId: nid(partner) });
      } else if (isCard(t.account_id) && !isCard(other) && amt > 0 && payCatOfCard.get(t.account_id) && partnerTop) {
        transactions.push({ ...tx, type: "payment", amount: amt, paymentLinkStatus: "linked", paymentLinkId: nid(partner), paymentFromAccountId: nid(other) });
      } else {
        transactions.push({ ...tx, type: "transfer", amount: amt, transferAccountId: nid(other), transferLinkId: nid(partner) });
      }
      continue;
    }
    if (subs.length) {
      const splits = subs.map((s) => {
        if (s.transfer_account_id && imported.has(s.transfer_account_id)) stats.splitTransfers++;
        return { categoryId: mapCat(s.category_id), amount: -dollars(s.amount) };
      });
      transactions.push({ ...tx, type: "expense", amount: -amt, categoryId: null, splits });
      continue;
    }
    const cat = mapCat(t.category_id);
    if (cat === RTA && amt > 0) transactions.push({ ...tx, type: "income", amount: amt, categoryId: null });
    else transactions.push({ ...tx, type: "expense", amount: -amt, categoryId: cat });
  }

  // Money at the start of the first month becomes the previous month's assignment; later months keep YNAB's own.
  const monthlyBudgets = {};
  const first = y.months?.[startMonth];
  if (!first) throw new Error(`YNAB month ${startMonth} is missing`);
  const openMonth = prevMonthKey(startMonth);
  for (const c of first.categories || []) {
    const carry = (Number(c.balance) || 0) - (Number(c.budgeted) || 0) - (Number(c.activity) || 0);
    if (!carry) continue;
    if (!catIds.has(c.id)) { if (c.id !== rtaId) stats.deletedCatMoney++; continue; }
    (monthlyBudgets[openMonth] ||= {})[nid(c.id)] = dollars(carry);
  }
  for (const [mk, m] of Object.entries(y.months || {})) {
    if (mk < startMonth) continue;
    for (const c of m.categories || []) {
      if (!c.budgeted || !catIds.has(c.id)) continue;
      (monthlyBudgets[mk] ||= {})[nid(c.id)] = dollars(c.budgeted);
    }
  }

  const budget = {
    id: nid(y.plan.id), name: name || `${y.plan.name} (from ${startMonth})`, createdAt: now, archived: false, ownerId: null,
    accounts, creditCards, categoryGroups: groups, categories, transactions, payees: [...payees.values()],
    monthlyBudgets, incomeFromLedger: true, inflowAdjust: {},
  };
  return { budget, stats, map: { nid, mapCat, imported, rtaId } };
}
