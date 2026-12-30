// A calendar year: what came in, what was spent, and each category by month. The same figures as Budget history. Pure.
import { budgetHistoryData, spentByCategory } from "./views/budget/history.js";
import { monthLabel, round2, todayKey } from "./util.js";

const sum = (list, key) => round2(list.reduce((n, r) => n + r[key], 0));
const monthName = (mk, long) => (long ? monthLabel(mk).split(" ")[0] : new Date(`${mk}-15T12:00:00`).toLocaleDateString("en-US", { month: "short" }));

export const monthSpan = (months, long = true) => (!months.length ? "" : [...new Set([months[0], months.at(-1)])].map((m) => monthName(m, long)).join(" to "));

const cache = new WeakMap();
function history(budget, today) {
  const hit = cache.get(budget);
  if (hit?.today === today) return hit.rows;
  const now = today.slice(0, 7);
  const rows = budgetHistoryData(budget, now).filter((r) => r.month <= now);
  const first = rows.findIndex((r) => r.income || r.spent);
  const kept = first < 0 ? [] : rows.slice(first);
  cache.set(budget, { today, rows: kept });
  return kept;
}

export const yearsOf = (budget, today = todayKey()) => [...new Set(history(budget, today).map((r) => r.month.slice(0, 4)))];

function byCategory(budget, months) {
  const out = new Map();
  for (const mk of months) for (const [id, n] of spentByCategory(budget, mk)) {
    const months = out.get(id) || {};
    months[mk] = n;
    out.set(id, months);
  }
  return out;
}

/**
 * `avg` covers finished months only (`avgMonths`), null while there are none.
 * `more` is the change since the same part of last year, null unless last year has all of it.
 */
export function yearView(budget, year, today = todayKey()) {
  const rows = history(budget, today);
  const now = today.slice(0, 7);
  const mine = rows.filter((r) => r.month.startsWith(year));
  const done = mine.filter((r) => r.month < now).map((r) => r.month);
  const back = (mk) => `${Number(year) - 1}${mk.slice(4)}`;
  const compare = mine.length > 0 && rows.length > 0 && rows[0].month <= back(mine[0].month);
  // Last year stops at the same day.
  const before = compare ? byCategory({ ...budget, transactions: (budget.transactions || []).filter((t) => String(t.date) <= back(today)) }, mine.map((r) => back(r.month))) : null;
  const names = new Map((budget.categories || []).map((c) => [c.id, c]));
  const all = (months) => round2(Object.values(months || {}).reduce((n, v) => n + v, 0));
  const cats = [...byCategory(budget, mine.map((r) => r.month))].map(([id, months]) => {
    const total = all(months);
    return {
      id, months, total, name: names.get(id)?.name || "No category", archived: !!names.get(id)?.archived,
      avg: done.length ? round2(done.reduce((n, m) => n + (months[m] || 0), 0) / done.length) : null,
      more: before ? round2(total - all(before.get(id))) : null,
    };
  }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const income = sum(mine, "income"), spent = sum(mine, "spent");
  return { year, rows: mine, cats, income, spent, kept: round2(income - spent), avgMonths: done, compared: !!before };
}

const cell = (v) => {
  const s = String(v);
  // A name starting like a formula would run in a spreadsheet.
  const safe = typeof v !== "number" && /^[=+\-@\t]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function yearCsv(view) {
  const months = view.rows.map((r) => r.month);
  const line = (name, of, total, avg) => [name, ...months.map(of), total, avg ?? ""];
  const mean = (key) => (view.avgMonths.length ? round2(sum(view.rows.filter((r) => view.avgMonths.includes(r.month)), key) / view.avgMonths.length) : "");
  const rowOf = (m) => view.rows.find((r) => r.month === m);
  return [
    ["Category", ...months.map((m) => monthLabel(m)), `${view.year} total`, view.avgMonths.length ? `Average a month (${monthSpan(view.avgMonths, false)})` : "Average a month"],
    line("Came in", (m) => rowOf(m).income, view.income, mean("income")),
    line("Spent", (m) => rowOf(m).spent, view.spent, mean("spent")),
    ...view.cats.map((c) => line(c.name, (m) => c.months[m] || 0, c.total, c.avg)),
  ].map((r) => r.map(cell).join(",")).join("\r\n");
}
