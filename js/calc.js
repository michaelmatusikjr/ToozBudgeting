/** Zero-based budget math. Matches the ToozBudget rules: rollover, return, max, date goals, RTA. */
import { monthKey, prevMonth, nextMonth, round2, todayKey, RTA } from "./util.js";
import { goalFor } from "./goalhistory.js";

export const countedCategory = (tx) => (tx.categoryConfirmed === false ? null : tx.categoryId);

const EMPTY = Object.freeze({});
const spentCache = new WeakMap();
const baseSpentCache = new WeakMap();
const linesCache = new WeakMap();
const unfundedCache = new WeakMap();
const monthsCache = new WeakMap();
const inflowsCache = new WeakMap();

/**
 * Money that reached Ready to Assign each month, straight from the ledger: income on any account,
 * bank balance adjustments, and lines categorized to Ready to Assign (an outflow takes money out).
 * inflowAdjust holds the frozen difference carried over from budgets that stored a monthly total.
 */
export function inflowsOf(budget) {
  if (!budget) return EMPTY;
  const hit = inflowsCache.get(budget);
  if (hit) return hit;
  const out = {};
  const add = (mk, v) => { if (v) out[mk] = (out[mk] || 0) + v; };
  // Card adjustments change debt, not Ready to Assign. Anything else counts, even on an account since deleted
  // (closing one leaves its opening income and its closing adjustment behind).
  const cards = new Set((budget.creditCards || []).map((c) => c.id));
  for (const tx of budget.transactions || []) {
    if (!tx.date) continue;
    const mk = tx.date.slice(0, 7);
    const amt = Number(tx.amount) || 0;
    // On a card, Ready to Assign lines (cash back in, or an outflow sent there) only change the debt, as in YNAB:
    // the payment category keeps what it holds. Only the part that moves a credit balance on the card counts,
    // and fundingLines' overpaid handles that. Checked against YNAB: USAA PERKS cash back and the Shein lines on
    // owing cards left Ready to Assign alone; a Target RedCard adjustment against a $64.11 credit took $64.11.
    if (cards.has(tx.accountId)) continue;
    // Moved from a card to the bank (a cash advance): borrowed, but yours to budget.
    if (tx.type === "transfer" && amt > 0 && cards.has(tx.transferAccountId)) add(mk, amt);
    if (tx.type === "income") add(mk, Math.abs(amt));
    else if (tx.type === "adjustment") add(mk, amt);
    else if (tx.type === "expense") {
      if (tx.splits?.length) { for (const sp of tx.splits) if (sp.categoryId === RTA) add(mk, -(Number(sp.amount) || 0)); }
      else if (countedCategory(tx) === RTA) add(mk, -amt);
    }
  }
  for (const [mk, v] of Object.entries(budget.inflowAdjust || {})) add(mk, Number(v) || 0);
  for (const k of Object.keys(out)) out[k] = round2(out[k]);
  inflowsCache.set(budget, out);
  return out;
}

export function dataMonths(budget) {
  if (!budget) return [];
  const hit = monthsCache.get(budget);
  if (hit) return hit;
  const set = new Set();
  for (const k of Object.keys(budget.monthlyBudgets || {})) set.add(k);
  for (const k of Object.keys(budget.inflowAdjust || {})) set.add(k);
  for (const tx of budget.transactions || []) if (tx.date) set.add(tx.date.slice(0, 7));
  const out = [...set].sort();
  monthsCache.set(budget, out);
  return out;
}

export function budgetStart(budget) {
  const m = dataMonths(budget);
  return m.length ? m[0] : null;
}

/** Per-month, per-category spending straight from the ledger, plus one-sided card payments. Does not depend on assignments. */
function baseSpentByMonthCat(budget) {
  const hit = baseSpentCache.get(budget);
  if (hit) return hit;
  const map = {};
  const txs = budget.transactions || [];
  const cardIds = new Set((budget.creditCards || []).map((c) => c.id));
  const bankIds = new Set((budget.accounts || []).map((a) => a.id));
  const payCatOf = new Map();
  for (const c of budget.categories || []) if (c.creditCardId && !payCatOf.has(c.creditCardId)) payCatOf.set(c.creditCardId, c.id);
  const byId = new Map(txs.map((t) => [t.id, t]));
  const add = (mk, catId, amt) => {
    const bucket = (map[mk] ||= {});
    bucket[catId] = (bucket[catId] || 0) + amt;
  };
  for (const tx of txs) {
    if (!tx.date) continue;
    const mk = tx.date.slice(0, 7);
    if (tx.type === "expense" || tx.type === "payment") {
      if (tx.splits?.length) {
        for (const sp of tx.splits) {
          if (!sp.categoryId) continue;
          add(mk, sp.categoryId, Number(sp.amount));
        }
      } else if (countedCategory(tx)) {
        add(mk, tx.categoryId, Number(tx.amount));
      }
    }
    // A card-side payment with no bank-side partner still reduces the card's payment category once.
    if (tx.type === "payment" && !tx.categoryId && cardIds.has(tx.accountId)) {
      const partner = tx.paymentLinkStatus === "linked" ? byId.get(tx.paymentLinkId) : null;
      const hasBankSide = !!partner && partner.type === "payment" && !!partner.categoryId;
      const pay = payCatOf.get(tx.accountId);
      if (!hasBankSide && pay) add(mk, pay, Math.abs(Number(tx.amount) || 0));
    }
    // A bank-to-card transfer is a payment when the card side goes down.
    if (tx.type === "transfer" && cardIds.has(tx.accountId) && bankIds.has(tx.transferAccountId)) {
      const amt = Number(tx.amount) || 0;
      const pay = payCatOf.get(tx.accountId);
      if (amt < 0 && pay) add(mk, pay, -amt);
    }
  }
  baseSpentCache.set(budget, map);
  return map;
}

/**
 * Category activity by month. Payment categories also carry the derived funded move:
 * funded card spending is subtracted from their spent, so available goes up.
 * Funding depends on assignments, so the result is cached per budget and per assignment map.
 */
export function spentByMonthCat(budget, mb = budget?.monthlyBudgets || EMPTY) {
  if (!budget) return {};
  const base = baseSpentByMonthCat(budget);
  if (!(budget.creditCards || []).length) return base;
  let byMb = spentCache.get(budget);
  if (!byMb) { byMb = new WeakMap(); spentCache.set(budget, byMb); }
  const hit = byMb.get(mb);
  if (hit) return hit;
  const { moves, unfunded } = fundedMoves(budget, mb);
  let um = unfundedCache.get(budget);
  if (!um) { um = new WeakMap(); unfundedCache.set(budget, um); }
  um.set(mb, unfunded);
  const out = {};
  for (const [mk, bucket] of Object.entries(base)) out[mk] = { ...bucket };
  for (const [mk, bucket] of Object.entries(moves)) {
    const dest = (out[mk] ||= {});
    for (const [catId, net] of Object.entries(bucket)) {
      if (Math.abs(net) < 1e-9) continue;
      dest[catId] = (dest[catId] || 0) - net;
    }
  }
  byMb.set(mb, out);
  return out;
}

// Same day: purchases and refunds before payments, transfers and adjustments, then ledger order.
// Imported ledgers list same-day rows newest first, so array order alone would put a payment ahead of that day's purchases.
const lineRank = (ln) => (ln.tx.type === "expense" ? 0 : 1);
const cmpLine = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : lineRank(a) - lineRank(b) || a.idx - b.idx || a.sub - b.sub);

/** Assignment-independent facts about card purchases, per month and spending category. */
function fundingLines(budget) {
  const hit = linesCache.get(budget);
  if (hit) return hit;
  const cards = new Map((budget.creditCards || []).map((c) => [c.id, c]));
  const banks = new Set((budget.accounts || []).map((a) => a.id));
  const cats = new Map((budget.categories || []).map((c) => [c.id, c]));
  const payCatOf = new Map();
  for (const c of budget.categories || []) if (c.creditCardId && !payCatOf.has(c.creditCardId)) payCatOf.set(c.creditCardId, c.id);
  const lines = [];
  (budget.transactions || []).forEach((tx, idx) => {
    if (!tx.date) return;
    if (tx.splits?.length && tx.type === "expense") {
      tx.splits.forEach((sp, sub) => lines.push({ tx, date: tx.date, idx, sub, amount: Number(sp.amount) || 0, categoryId: sp.categoryId }));
    } else {
      lines.push({ tx, date: tx.date, idx, sub: 0, amount: Number(tx.amount) || 0, categoryId: countedCategory(tx) });
    }
  });
  lines.sort(cmpLine);
  const owed = new Map([...cards.values()].map((c) => [c.id, Number(c.balance) || 0]));
  const months = {};
  // The part of a card payment (or of cash back on the card) beyond what the card owes leaves the card in credit.
  // That money is still the household's, so it goes back to Ready to Assign.
  const overpaid = {};
  const entry = (mk, catId) => {
    const m = (months[mk] ||= new Map());
    let e = m.get(catId);
    if (!e) { e = { debt: [], cash: 0, inflow: 0, reversals: [] }; m.set(catId, e); }
    return e;
  };
  const isSpendCat = (id) => {
    const c = id ? cats.get(id) : null;
    return !!c && !c.creditCardId;
  };
  for (const ln of lines) {
    const { tx } = ln;
    const mk = tx.date.slice(0, 7);
    if (cards.has(tx.accountId)) {
      const prev = owed.get(tx.accountId) || 0;
      if (tx.type === "expense" && tx.subtype !== "starting_balance" && isSpendCat(ln.categoryId)) {
        if (ln.amount > 0) {
          const debt = prev > 0 ? ln.amount : Math.max(0, ln.amount + prev);
          const e = entry(mk, ln.categoryId);
          if (debt > 0) e.debt.push({ card: tx.accountId, amount: debt });
          e.cash += ln.amount - debt;
        } else if (ln.amount < 0) {
          const refund = -ln.amount;
          const red = prev > 0 ? Math.min(refund, prev) : 0;
          const e = entry(mk, ln.categoryId);
          e.inflow += refund;
          if (red > 0) e.reversals.push({ card: tx.accountId, amount: red });
        }
      }
      const toRta = tx.type === "expense" && ln.categoryId === RTA;
      const paid = tx.type === "payment" || tx.type === "income" ? Math.abs(ln.amount)
        : toRta && ln.amount < 0 ? -ln.amount
        : tx.type === "transfer" && banks.has(tx.transferAccountId) && ln.amount < 0 ? -ln.amount : 0;
      if (paid > 0) {
        const extra = paid - Math.max(0, prev);
        if (extra > 0.005) overpaid[mk] = (overpaid[mk] || 0) + Math.min(paid, extra);
      }
      // An outflow sent to Ready to Assign, or money moved to the bank, spends the card's credit balance first; that part leaves Ready to Assign.
      if ((toRta || (tx.type === "transfer" && banks.has(tx.transferAccountId))) && ln.amount > 0 && prev < 0) {
        const fromCredit = Math.min(ln.amount, -prev);
        if (fromCredit > 0.005) overpaid[mk] = (overpaid[mk] || 0) - fromCredit;
      }
      owed.set(tx.accountId, prev + txBalanceEffect({ type: tx.type, amount: ln.amount }, true));
    } else if (banks.has(tx.accountId) && tx.type === "expense" && isSpendCat(ln.categoryId)) {
      if (ln.amount > 0) entry(mk, ln.categoryId).cash += ln.amount;
      else if (ln.amount < 0) entry(mk, ln.categoryId).inflow += -ln.amount;
    }
  }
  const spendCats = [...new Set(Object.values(months).flatMap((m) => [...m.keys()]))];
  const first = lines.length ? lines[0].date.slice(0, 7) : null;
  const last = lines.length ? lines[lines.length - 1].date.slice(0, 7) : null;
  const out = { months, spendCats, payCatOf, first, last, overpaid };
  linesCache.set(budget, out);
  return out;
}

/** Roll forward one spending category's ending available into the next month. */
function rollFrom(cat, prevAvail, pk) {
  if (prevAvail < 0) return prevAvail;
  const g = goalFor(cat, pk);
  if (g?.type === "date") return Math.min(prevAvail, g.target || 0);
  const s = effectiveRollover(cat, pk);
  if (s === "return") return 0;
  if (s === "max") return Math.min(prevAvail, cat?.rolloverMax || 0);
  return prevAvail;
}

/**
 * Unfunded card spending (credit overspending) by month and spending category.
 * Like YNAB, a category overspent on a card starts the next month at 0: that part stays as card debt.
 * Cash overspending still carries into the next month.
 */
export function creditOverspent(budget, mb = budget?.monthlyBudgets || EMPTY) {
  if (!budget || !(budget.creditCards || []).length) return EMPTY;
  spentByMonthCat(budget, mb);
  return unfundedCache.get(budget)?.get(mb) || EMPTY;
}

/** Card overpayments by month: money left as card credit, returned to Ready to Assign. */
export function cardOverpaid(budget) {
  if (!budget || !(budget.creditCards || []).length) return EMPTY;
  return fundingLines(budget).overpaid;
}

/** A negative balance minus the part that was credit overspending in month pk. */
function forgiveCredit(prevAvail, unf, pk, catId) {
  if (prevAvail >= 0) return prevAvail;
  const u = unf[pk]?.[catId] || 0;
  return u ? Math.min(0, prevAvail + u) : prevAvail;
}

/**
 * Net money moved into each card's payment category by month, derived on the fly.
 * Funded card debt moves in; refunds that cut card debt move back out.
 */
function fundedMoves(budget, mb) {
  const f = fundingLines(budget);
  const unfunded = {};
  if (!f.first || !f.spendCats.length) return { moves: {}, unfunded };
  const base = baseSpentByMonthCat(budget);
  const catById = new Map((budget.categories || []).map((c) => [c.id, c]));
  const keys = Object.keys(mb || {});
  const mbFirst = keys.length ? keys.reduce((a, k) => (k < a ? k : a)) : null;
  let start = budgetStart(budget) || f.first;
  if (mbFirst && mbFirst < start) start = mbFirst;
  const moves = {};
  const bump = (mk, payCat, delta) => {
    if (!payCat) return;
    const b = (moves[mk] ||= {});
    b[payCat] = (b[payCat] || 0) + delta;
  };
  for (const catId of f.spendCats) {
    const cat = catById.get(catId);
    let prevFund = 0;
    let seen = false;
    let k = start;
    let guard = 0;
    while (k <= f.last && guard < 240) {
      const budgeted = Number((mb[k] || {})[catId] || 0);
      const sp = base[k]?.[catId] || 0;
      // Funding base: negative category balances do not carry into the next month's funding.
      const fundRoll = seen && prevFund >= 0 ? rollFrom(cat, prevFund, prevMonth(k)) : 0;
      const e = f.months[k]?.get(catId);
      if (e) {
        const money = fundRoll + budgeted + e.inflow;
        const remaining = money - e.cash;
        const total = e.debt.reduce((t, d) => t + d.amount, 0);
        // Cents, not floats: a category spent to exactly zero must not read as a hair short.
        let left = remaining < -0.005 ? 0 : Math.min(total, Math.max(0, remaining));
        if (total - left > 0.005) (unfunded[k] ||= {})[catId] = total - left;
        for (const d of e.debt) {
          const a = Math.min(d.amount, left);
          left -= a;
          bump(k, f.payCatOf.get(d.card), a);
        }
        for (const r of e.reversals) bump(k, f.payCatOf.get(r.card), -r.amount);
      }
      prevFund = budgeted - sp + fundRoll;
      seen = true;
      k = nextMonth(k);
      guard++;
    }
  }
  return { moves, unfunded };
}

/** Signed effect of one transaction on its account balance. */
export function txBalanceEffect(tx, card) {
  const amt = Number(tx.amount) || 0;
  if (tx.type === "income") return card ? -Math.abs(amt) : Math.abs(amt);
  if (tx.type === "expense") return card ? amt : -amt;
  if (tx.type === "transfer") return amt;
  if (tx.type === "payment") return -Math.abs(amt);
  if (tx.type === "adjustment") return amt;
  return 0;
}

export function accountBalances(budget, throughMonth) {
  const map = {};
  for (const a of budget.accounts || []) map[a.id] = Number(a.balance) || 0;
  for (const c of budget.creditCards || []) map[c.id] = Number(c.balance) || 0;
  const card = (id) => (budget.creditCards || []).some((c) => c.id === id);
  for (const tx of budget.transactions || []) {
    if (map[tx.accountId] === undefined) continue;
    if (throughMonth && String(tx.date || "").slice(0, 7) > throughMonth) continue;
    map[tx.accountId] += txBalanceEffect(tx, card(tx.accountId));
  }
  for (const k of Object.keys(map)) map[k] = round2(map[k]);
  return map;
}

export function effectiveRollover(cat, mk) {
  if (!cat) return "rollover";
  const changes = cat.rolloverChanges || [];
  if (!changes.length) return cat.rollover || "rollover";
  const applicable = changes.filter((c) => c.month <= mk).sort((a, b) => b.month.localeCompare(a.month));
  return applicable[0]?.type || cat.rollover || "rollover";
}

function earliestKey(obj) {
  let min = null;
  if (!obj) return min;
  for (const k of Object.keys(obj)) if (!min || k < min) min = k;
  return min;
}

/** First month, including any preview assignment maps that start earlier than the saved budget. */
function rangeStart(budget, mb, inf) {
  let start = budgetStart(budget);
  if (mb && mb !== budget.monthlyBudgets) {
    const k = earliestKey(mb);
    if (k && (!start || k < start)) start = k;
  }
  if (inf && inf !== inflowsOf(budget)) {
    const k = earliestKey(inf);
    if (k && (!start || k < start)) start = k;
  }
  return start;
}

function monthsThrough(budget, mk, mb, inf) {
  const start = rangeStart(budget, mb, inf) || mk;
  const out = [];
  let k = start;
  let guard = 0;
  while (k <= mk && guard < 240) {
    out.push(k);
    k = nextMonth(k);
    guard++;
  }
  if (!out.length) out.push(mk);
  return out;
}

/** Available for one category at mk, walking forward from the budget's first month. */
export function available(budget, catId, mk, mb = budget.monthlyBudgets || {}, inf = inflowsOf(budget)) {
  const cat = (budget.categories || []).find((c) => c.id === catId);
  const spent = spentByMonthCat(budget, mb);
  const unf = creditOverspent(budget, mb);
  const months = monthsThrough(budget, mk, mb, inf);
  let prevAvail = 0;
  let seen = false;
  for (const m of months) {
    const budgeted = Number((mb[m] || {})[catId] || 0);
    const sp = spent[m]?.[catId] || 0;
    if (!seen) {
      prevAvail = budgeted - sp;
      seen = true;
      continue;
    }
    const pk = prevMonth(m);
    const roll = rollFrom(cat, forgiveCredit(prevAvail, unf, pk, catId), pk);
    prevAvail = budgeted - sp + roll;
  }
  return round2(prevAvail);
}

export function catReturned(budget, cat, mk, mb, inf) {
  const start = rangeStart(budget, mb, inf);
  if (!start || prevMonth(mk) < start) return 0;
  const pk = prevMonth(mk);
  const g = goalFor(cat, pk);
  if (g?.type !== "date") {
    const s = effectiveRollover(cat, pk);
    if (s !== "return" && s !== "max") return 0;
  }
  const pv = available(budget, cat.id, pk, mb, inf);
  if (pv <= 0) return 0;
  if (g?.type === "date") return Math.max(0, pv - Math.min(pv, g.target || 0));
  const s = effectiveRollover(cat, pk);
  if (s === "return") return pv;
  if (s === "max") return Math.max(0, pv - (cat.rolloverMax || 0));
  return 0;
}

export function returnedToRTA(budget, mk, mb = budget.monthlyBudgets || {}, inf = inflowsOf(budget), today = monthKey()) {
  const start = rangeStart(budget, mb, inf);
  if (!start || prevMonth(mk) < start) return 0;
  if (prevMonth(mk) >= today) return 0;
  return (budget.categories || []).reduce((t, cat) => t + catReturned(budget, cat, mk, mb, inf), 0);
}

export function readyToAssign(budget, mk, mb = budget.monthlyBudgets || {}, inf = inflowsOf(budget), today = monthKey()) {
  const start = rangeStart(budget, mb, inf);
  if (!start || mk < start) {
    const budgeted = Object.values(mb[mk] || {}).reduce((s, v) => s + Number(v), 0);
    return round2(Number(inf[mk] || 0) - budgeted);
  }
  const over = cardOverpaid(budget);
  let prev = 0;
  let k = start;
  let guard = 0;
  while (k <= mk && guard < 240) {
    const budgeted = Object.values(mb[k] || {}).reduce((s, v) => s + Number(v), 0);
    const inflow = Number(inf[k] || 0);
    const returned = returnedToRTA(budget, k, mb, inf, today);
    prev = prev + inflow + returned + (over[k] || 0) - budgeted;
    if (k === mk) return round2(prev);
    k = nextMonth(k);
    guard++;
  }
  return round2(prev);
}

export function furthestMonth(budget, viewMonth) {
  const keys = [viewMonth, ...Object.keys(budget.monthlyBudgets || {})].filter(Boolean).sort();
  return keys[keys.length - 1] || viewMonth;
}

export function globalFree(budget, viewMonth, today = monthKey()) {
  return readyToAssign(budget, furthestMonth(budget, viewMonth), budget.monthlyBudgets || {}, inflowsOf(budget), today);
}

export function assignedAhead(budget, month) {
  return Object.entries(budget.monthlyBudgets || {})
    .filter(([mk]) => mk > month)
    .reduce((sum, [, vals]) => sum + Object.values(vals).reduce((s, v) => s + Number(v), 0), 0);
}

export function getGoalMetrics(cat, avail, budgetedThisMonth, month) {
  const goal = goalFor(cat, month);
  if (!goal?.type) return null;
  const { type, target, targetDate } = goal;
  const tgt = target || 0;
  if (type === "savings") {
    const p = tgt > 0 ? Math.min(100, (avail / tgt) * 100) : 0;
    return { type, target: tgt, current: avail, progress: p, complete: avail >= tgt - 0.005 };
  }
  if (type === "monthly") {
    const needed = Math.max(0, tgt - budgetedThisMonth);
    return { type, target: tgt, budgeted: budgetedThisMonth, needed, underfunded: budgetedThisMonth < tgt - 0.005 };
  }
  if (type === "date" && targetDate) {
    const [ty, tm] = targetDate.split("-").map(Number);
    const [cy, cm] = month.split("-").map(Number);
    // This month and the target month both count, and what is already in this month doesn't shrink its share.
    const monthsLeft = Math.max(1, (ty - cy) * 12 + (tm - cm) + 1);
    const stillNeeded = Math.max(0, tgt - (avail - budgetedThisMonth));
    const monthlyNeeded = Math.round((stillNeeded / monthsLeft) * 100) / 100;
    const complete = avail >= tgt - 0.005;
    const onTrack = complete || budgetedThisMonth >= monthlyNeeded - 0.005;
    const expired = month > targetDate;
    return { type, target: tgt, current: avail, monthsLeft, monthlyNeeded, onTrack, complete, expired, targetDate };
  }
  return null;
}

export function trailingAvg(budget, catId, mk) {
  const spent = spentByMonthCat(budget);
  const start = budgetStart(budget);
  let k = prevMonth(mk);
  let sum = 0, count = 0, any = false;
  // A month with no spending counts as zero, but not one from before the budget began.
  for (; count < 3 && start && k >= start; k = prevMonth(k), count++) {
    const n = spent[k]?.[catId];
    if (n !== undefined) { any = true; sum += n; }
  }
  return any ? { avg: sum / count, monthsUsed: count } : null;
}

export function monthHasAssigned(budget, mk) {
  return Object.values((budget.monthlyBudgets || {})[mk] || {}).some((v) => Number(v) !== 0);
}
export function monthHasActivity(budget, mk) {
  return (budget.transactions || []).some((tx) => tx.date?.startsWith(mk));
}
export function monthAccessible(budget, mk, today = monthKey()) {
  if (mk <= today) {
    if (mk === today) return true;
    return monthHasActivity(budget, mk) || monthHasAssigned(budget, mk);
  }
  if (mk === nextMonth(today)) return true;
  return monthHasAssigned(budget, prevMonth(mk));
}

/** Build a snapshot used by the budget view so rows don't recompute independently. */
export function budgetSnapshot(budget, month, today = monthKey()) {
  const mb = budget.monthlyBudgets || {};
  const inf = inflowsOf(budget);
  const cats = {};
  for (const cat of budget.categories || []) {
    cats[cat.id] = available(budget, cat.id, month, mb, inf);
  }
  const spent = spentByMonthCat(budget, mb)[month] || {};
  const balances = accountBalances(budget);
  return {
    month,
    today,
    available: cats,
    activity: spent,
    budgeted: mb[month] || {},
    rta: readyToAssign(budget, month, mb, inf, today),
    free: globalFree(budget, month, today),
    ahead: assignedAhead(budget, month),
    returned: returnedToRTA(budget, month, mb, inf, today),
    balances,
    inflow: Number(inf[month] || 0),
  };
}

export function overspentMonths(budget, today = monthKey()) {
  const start = budgetStart(budget);
  if (!start) return [];
  const spent = spentByMonthCat(budget);
  const unf = creditOverspent(budget);
  const cats = (budget.categories || []).filter((c) => !c.archived && !c.creditCardId);
  const prev = new Map();
  const out = [];
  let mk = start;
  let guard = 0;
  let first = true;
  while (mk <= today && guard < 240) {
    const bad = [];
    for (const cat of cats) {
      const budgeted = Number((budget.monthlyBudgets?.[mk] || {})[cat.id] || 0);
      const sp = spent[mk]?.[cat.id] || 0;
      // Same rollover as available(), walked once for every category.
      const pk = prevMonth(mk);
      const avail = first ? budgeted - sp : budgeted - sp + rollFrom(cat, forgiveCredit(prev.get(cat.id) || 0, unf, pk, cat.id), pk);
      prev.set(cat.id, avail);
      if (avail < -0.005) bad.push(cat);
    }
    if (bad.length) out.push({ month: mk, cats: bad });
    first = false;
    mk = nextMonth(mk);
    guard++;
  }
  return out;
}

/**
 * Money check: every dollar in the bank (plus any credit sitting on a card) must be in a category or in
 * Ready to Assign. Holds to the cent on every month of the imported YNAB budgets once three known
 * differences are allowed for: this month's credit overspending (spent on a card, not yet budgeted, so it is
 * card debt rather than missing cash), spending with no category yet (Fix Transactions lists it), and the
 * frozen inflowAdjust carried from budgets that stored a monthly total.
 */
export function moneyGap(budget, mk, today = monthKey()) {
  const end = `${mk}-31`;
  const cards = new Set((budget.creditCards || []).map((c) => c.id));
  const bal = {};
  for (const a of budget.accounts || []) bal[a.id] = Number(a.balance) || 0;
  for (const c of budget.creditCards || []) bal[c.id] = Number(c.balance) || 0;
  let uncategorized = 0;
  for (const tx of budget.transactions || []) {
    if (!tx.date || tx.date > end) continue;
    if (bal[tx.accountId] !== undefined) bal[tx.accountId] += txBalanceEffect(tx, cards.has(tx.accountId));
    if (tx.type === "expense" && !countedCategory(tx) && !tx.splits?.length && !cards.has(tx.accountId)) uncategorized += Number(tx.amount) || 0;
  }
  let have = 0;
  for (const a of budget.accounts || []) have += bal[a.id];
  for (const c of budget.creditCards || []) have += Math.max(0, -bal[c.id]);
  const mb = budget.monthlyBudgets || {};
  const inf = inflowsOf(budget);
  let inCats = 0;
  for (const cat of budget.categories || []) inCats += available(budget, cat.id, mk, mb, inf);
  const overspent = Object.values(creditOverspent(budget, mb)[mk] || {}).reduce((t, v) => t + v, 0);
  const adjust = Object.entries(budget.inflowAdjust || {}).reduce((t, [k, v]) => (k <= mk ? t + (Number(v) || 0) : t), 0);
  return round2(have - inCats - readyToAssign(budget, mk, mb, inf, today) - overspent + uncategorized + adjust);
}

const moneyCheckCache = new WeakMap();

/**
 * null when the books balance this month; otherwise { month, gap } naming the first month that is off.
 * Only the current month is checked on a normal render; the full walk back runs only when it is off.
 */
export function moneyCheck(budget, today = monthKey()) {
  if (!budget) return null;
  const hit = moneyCheckCache.get(budget);
  if (hit && hit.today === today) return hit.result;
  const months = dataMonths(budget).filter((m) => m <= today);
  let result = null;
  if (months.length) {
    const last = months[months.length - 1];
    if (Math.abs(moneyGap(budget, last, today)) > 0.005) {
      for (const m of months) {
        const gap = moneyGap(budget, m, today);
        if (Math.abs(gap) > 0.005) { result = { month: m, gap }; break; }
      }
    }
  }
  moneyCheckCache.set(budget, { today, result });
  return result;
}

export function lastReconciledDate(budget, accId) {
  const acc = (budget.accounts || []).find((a) => a.id === accId) || (budget.creditCards || []).find((c) => c.id === accId);
  const txDate = (budget.transactions || [])
    .filter((tx) => tx.reconciled && tx.accountId === accId)
    .map((tx) => tx.date)
    .sort()
    .pop();
  const candidates = [acc?.reconciledDate, acc?.lastReconciledDisplay, txDate].filter(Boolean);
  return candidates.length ? candidates.sort().pop() : null;
}

export function daysSince(dateStr, today = todayKey()) {
  const a = new Date(`${today}T00:00:00`).getTime();
  const b = new Date(`${dateStr}T00:00:00`).getTime();
  return Math.floor((a - b) / 86400000);
}

export function staleReconcile(budget, today = todayKey()) {
  const cutoff = (() => {
    const [y, m, d] = today.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - 30);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  })();
  const stale = [];
  for (const a of budget.accounts || []) {
    if (a.archived) continue;
    const when = lastReconciledDate(budget, a.id);
    if (!when || when < cutoff) stale.push({ id: a.id, name: a.name, isCard: false, when: when || null });
  }
  for (const c of budget.creditCards || []) {
    if (c.archived) continue;
    const when = lastReconciledDate(budget, c.id);
    if (!when || when < cutoff) stale.push({ id: c.id, name: c.name, isCard: true, when: when || null });
  }
  return stale;
}

export function ccMismatches(budget, month) {
  const bal = accountBalances(budget, month);
  const out = [];
  for (const cc of budget.creditCards || []) {
    if (cc.archived) continue;
    const pay = (budget.categories || []).find((c) => c.creditCardId === cc.id);
    if (!pay) continue;
    const owed = bal[cc.id] || 0;
    const setAside = available(budget, pay.id, month);
    if (owed > 0.005 && setAside < owed - 0.005) out.push({ card: cc, pay, owed, setAside, short: owed - Math.max(0, setAside) });
  }
  return out;
}


/** Subset of transactions whose signed amounts sum to -target. Newest first. */
export function findUnclearedSuggestion(txList, target) {
  const need = Math.round(-target * 100);
  if (need === 0 || !txList?.length) return null;
  const sorted = [...txList].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const cents = sorted.map((tx) => Math.round(round2(Number(tx.amount)) * 100));
  if (sorted.length > 22) return null;
  let reach = new Map([[0, null]]);
  for (let i = 0; i < sorted.length; i++) {
    const additions = [];
    for (const [sum] of reach) {
      const next = sum + cents[i];
      if (!reach.has(next)) additions.push([next, { idx: i, prev: sum }]);
    }
    for (const [s, info] of additions) reach.set(s, info);
    if (reach.has(need)) break;
  }
  if (!reach.has(need)) return null;
  const ids = [];
  let cur = need;
  while (cur !== 0) {
    const info = reach.get(cur);
    if (!info) break;
    ids.push(sorted[info.idx].id);
    cur = info.prev;
  }
  return ids.length ? ids : null;
}
