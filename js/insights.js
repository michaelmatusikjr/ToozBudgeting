// Days of buffer and age of money over time. No DOM.
import { txBalanceEffect } from "./calc.js";
import { todayKey, addDays } from "./util.js";

const DAY = 86400000;
const days = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / DAY);
const monthEnd = (key) => { const [y, m] = key.split("-").map(Number); return `${key}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; };

/** Oldest money is spent first. */
export function spendAges(budget) {
  const cash = new Set((budget.accounts || []).filter((a) => !a.archived).map((a) => a.id));
  const events = (budget.transactions || [])
    .filter((t) => cash.has(t.accountId) && t.type !== "transfer")
    .map((t) => ({ date: t.date, fx: txBalanceEffect(t, false) }))
    .filter((e) => e.date && Math.abs(e.fx) > 0.005)
    .sort((a, b) => a.date.localeCompare(b.date) || b.fx - a.fx);
  const queue = [];
  const out = [];
  for (const e of events) {
    if (e.fx > 0) { queue.push({ date: e.date, left: e.fx }); continue; }
    let need = -e.fx, weighted = 0;
    while (need > 0.005 && queue.length) {
      const lot = queue[0];
      const take = Math.min(need, lot.left);
      weighted += take * days(lot.date, e.date);
      lot.left -= take; need -= take;
      if (lot.left < 0.005) queue.shift();
    }
    const used = -e.fx - need;
    if (used > 0.005) out.push({ date: e.date, age: weighted / used });
  }
  return out;
}

// Over this, a purchase can be left out as one-time.
export const LARGE = 300;
const isSpend = (t) => t.type === "expense" && t.subtype !== "starting_balance";
export const isLarge = (t) => isSpend(t) && Number(t.amount) > LARGE;
const alwaysIds = (budget) => new Set((budget.categories || []).filter((c) => c.bufferAlways).map((c) => c.id));
const lines = (t) => (t.splits?.length ? t.splits : [t]);
export const isAlways = (budget, t) => { const ids = alwaysIds(budget); return lines(t).every((l) => ids.has(l.categoryId)); };

/** Dollars of it that don't count. An always-counted category wins over an earlier "leave out". */
export function outAmount(budget, t) {
  if (t.buffer !== "out" || !isLarge(t)) return 0;
  const ids = alwaysIds(budget);
  if (!t.splits?.length) return ids.has(t.categoryId) ? 0 : Number(t.amount);
  return t.splits.filter((l) => !ids.has(l.categoryId)).reduce((s, l) => s + Math.abs(Number(l.amount) || 0), 0);
}

const newest = (list) => list.sort((a, b) => b.date.localeCompare(a.date));

/** Unanswered ones inside the 90 days that today's figure is built from. */
export function largeSpends(budget, today = todayKey()) {
  const from = addDays(today, -90);
  return newest((budget.transactions || []).filter((t) => isLarge(t) && !t.buffer && t.date > from && t.date <= today && !isAlways(budget, t)));
}

export const leftOutSpends = (budget) => newest((budget.transactions || []).filter((t) => t.date && outAmount(budget, t) > 0.005));

function figuresOn(budget, date) {
  const cash = (budget.accounts || []).filter((a) => !a.archived);
  const ids = new Set(cash.map((a) => a.id));
  let balance = cash.reduce((s, a) => s + (Number(a.balance) || 0), 0);
  let spent = 0;
  const from = addDays(date, -90);
  for (const t of budget.transactions || []) {
    if (!t.date || t.date > date) continue;
    if (ids.has(t.accountId)) balance += txBalanceEffect(t, false);
    if (isSpend(t) && t.date > from) spent += (Number(t.amount) || 0) - outAmount(budget, t);
  }
  return { balance, perDay: spent / 90 };
}

export const NEEDS_HISTORY = "Three months of spending is needed to make an assessment.";
export function enoughHistory(budget, date = todayKey()) {
  const from = addDays(date, -90);
  return (budget.transactions || []).some((t) => isSpend(t) && t.date && t.date <= from);
}

// Buffer is measured as of 1 a.m. on `date`, so only what is dated before it counts.
export function bufferAt(budget, date = todayKey()) {
  const { balance, perDay } = figuresOn(budget, addDays(date, -1));
  const buffer = enoughHistory(budget, date) && perDay > 0.005 ? Math.max(0, balance) / perDay : null;
  return { date, balance, perDay, buffer };
}

const CHART = { day: 30, week: 52, month: 12 };

export function bufferSeries(budget, by = "day", today = todayKey()) {
  const sunday = addDays(today, -new Date(`${today}T12:00:00`).getDay());
  const [y, m] = today.split("-").map(Number);
  const back = { day: (i) => addDays(today, -i), week: (i) => addDays(sunday, -7 * i), month: (i) => todayKey(new Date(y, m - 1 - i, 1)) }[by];
  return Array.from({ length: CHART[by] }, (_, i) => {
    const p = bufferAt(budget, back(CHART[by] - 1 - i));
    return { date: p.date, buffer: p.buffer == null ? null : Math.floor(p.buffer) };
  });
}

/** Buffer as of the 1st, age of money at month-end. */
export function insightSeries(budget, today = todayKey(), months = 12) {
  const ages = spendAges(budget);
  const out = [];
  let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  for (let i = 0; i < months; i++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    const date = i === 0 ? today : monthEnd(key);
    const ready = enoughHistory(budget, date);
    const recent = ready ? ages.filter((a) => a.date <= date).slice(-10) : [];
    out.unshift({
      month: key, ...bufferAt(budget, `${key}-01`),
      age: recent.length ? recent.reduce((s, a) => s + a.age, 0) / recent.length : null,
    });
    m -= 1; if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

export const reachDate = (p) => (p?.buffer == null ? null : addDays(p.date, Math.trunc(p.buffer)));

const MONTH_DAYS = 365 / 12;
const BUFFER_GOALS = [7, 14, 30, 60, 90];

// Raw balance covers an overdraft.
function dollarsTo(p, goal) {
  let need = Math.max(1, Math.ceil(goal * p.perDay - p.balance - 1e-6));
  if (Math.floor((p.balance + need) / p.perDay) < goal) need += 1;
  return need;
}

// Monthly cut that makes the money last `goal` days; null with none.
function monthlyCut(p, goal) {
  if (p.balance <= 0) return null;
  let cut = Math.max(1, Math.ceil((p.perDay - p.balance / goal) * MONTH_DAYS - 1e-6));
  if (Math.floor(p.balance / (p.perDay - cut / MONTH_DAYS)) < goal) cut += 1;
  return cut;
}

export function bufferProgress(now) {
  if (now?.buffer == null) return null;
  const days = Math.floor(now.buffer);
  const goal = BUFFER_GOALS.find((g) => g > days) ?? (Math.floor(days / 30) + 1) * 30;
  return { days, goal, need: dollarsTo(now, goal), less: monthlyCut(now, goal) };
}

/** Null when cash isn't growing. A new account's opening balance isn't growth. */
export function paceDate(budget, need, today = todayKey()) {
  const cash = new Set((budget.accounts || []).filter((a) => !a.archived).map((a) => a.id));
  const from = addDays(today, -90);
  const grew = (budget.transactions || []).filter((t) => cash.has(t.accountId) && t.subtype !== "starting_balance" && t.date > from && t.date <= today)
    .reduce((s, t) => s + txBalanceEffect(t, false), 0);
  const wait = grew > 0.005 ? Math.ceil((need / grew) * 90) : Infinity;
  return wait <= 3650 ? addDays(today, wait) : null;
}

// Spread so a step takes at most this share of monthly spending.
const EASY_CUT = 0.1;

export function bufferSteps(p) {
  if (p?.buffer == null) return [];
  const have = Math.floor(p.buffer);
  return [1, 7, 30].map((more) => {
    const need = dollarsTo(p, have + more);
    const months = Math.max(1, Math.ceil(need / (p.perDay * MONTH_DAYS * EASY_CUT)));
    return { more, need, months, less: Math.ceil(need / months) };
  });
}
