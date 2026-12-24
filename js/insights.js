// Budget insights from the transactions: days of buffer and age of money, for the last month-ends. No DOM.
import { txBalanceEffect } from "./calc.js";
import { todayKey, addDays } from "./util.js";

const DAY = 86400000;
const days = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / DAY);
const monthEnd = (key) => { const [y, m] = key.split("-").map(Number); return `${key}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; };

/** Oldest money is spent first; each spend's age is the average age in days of the dollars it used. */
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

function figuresOn(budget, date) {
  const cash = (budget.accounts || []).filter((a) => !a.archived);
  const ids = new Set(cash.map((a) => a.id));
  let balance = cash.reduce((s, a) => s + (Number(a.balance) || 0), 0);
  let spent = 0;
  const from = addDays(date, -90);
  for (const t of budget.transactions || []) {
    if (!t.date || t.date > date) continue;
    if (ids.has(t.accountId)) balance += txBalanceEffect(t, false);
    if (t.type === "expense" && t.subtype !== "starting_balance" && t.date > from) spent += Number(t.amount) || 0;
  }
  return { balance, perDay: spent / 90 };
}

export function insightSeries(budget, today = todayKey(), months = 12) {
  const ages = spendAges(budget);
  const out = [];
  let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  for (let i = 0; i < months; i++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    const date = i === 0 ? today : monthEnd(key);
    const { balance, perDay } = figuresOn(budget, date);
    const recent = ages.filter((a) => a.date <= date).slice(-10);
    out.unshift({
      month: key, date, balance, perDay,
      buffer: perDay > 0.005 ? Math.max(0, balance) / perDay : null,
      age: recent.length ? recent.reduce((s, a) => s + a.age, 0) / recent.length : null,
    });
    m -= 1; if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

// Whole days only.
export const reachDate = (p) => (p?.buffer == null ? null : addDays(p.date, Math.trunc(p.buffer)));

const MONTH_DAYS = 365 / 12;
const BUFFER_GOALS = [7, 14, 30, 60, 90];

// Raw balance, so an overdrawn one is covered too.
function dollarsTo(p, goal) {
  let need = Math.max(1, Math.ceil(goal * p.perDay - p.balance - 1e-6));
  if (Math.floor((p.balance + need) / p.perDay) < goal) need += 1;
  return need;
}

// The cut in monthly spending at which today's money lasts `goal` days; null with no money to stretch.
function monthlyCut(p, goal) {
  if (p.balance <= 0) return null;
  let cut = Math.max(1, Math.ceil((p.perDay - p.balance / goal) * MONTH_DAYS - 1e-6));
  if (Math.floor(p.balance / (p.perDay - cut / MONTH_DAYS)) < goal) cut += 1;
  return cut;
}

export function bufferProgress(before, now) {
  if (now?.buffer == null) return null;
  const days = Math.floor(now.buffer);
  const goal = BUFFER_GOALS.find((g) => g > days) ?? (Math.floor(days / 30) + 1) * 30;
  const last = before?.buffer == null ? null : Math.floor(before.buffer);
  const step = BUFFER_GOALS.findLast((g) => g <= days);
  const passed = days >= 120 ? Math.floor(days / 30) * 30 : step;
  const reached = last != null && passed != null && last < passed ? passed : null;
  return { days, goal, last, reached, need: dollarsTo(now, goal), less: monthlyCut(now, goal), change: last == null ? null : days - last };
}

// Saving for a step is spread so it takes no more than this share of a month's spending.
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
