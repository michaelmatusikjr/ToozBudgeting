// Budget History: range tabs, month/year grouping and the chart.
import { renderInsights } from "../insights.js";
import { h, clear, btn, openSheet } from "../../ui.js";
import { deviceGet, deviceSet } from "../../store.js";
import { fmt, monthLabel, monthLabelShort, monthKey, prevMonth, nextMonth, round2, RTA } from "../../util.js";
import { budgetStart, furthestMonth, readyToAssign, inflowsOf } from "../../calc.js";

function svgEl(tag, attrs = {}, ...kids) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") el.textContent = String(v);
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid);
  }
  return el;
}

function axisMoney(v) {
  const n = Math.round(v);
  const s = Math.abs(n).toLocaleString("en-US");
  return (n < 0 ? "−$" : "$") + s;
}

/** What a transaction spent, as [category id, amount]; money sent to Ready to Assign isn't spending. */
const spentLines = (tx) => (tx.type !== "expense" || tx.subtype === "starting_balance" ? []
  : (tx.splits?.length ? tx.splits : [tx]).filter((l) => l.categoryId !== RTA && l.categoryConfirmed !== false).map((l) => [l.categoryId || "", Number(l.amount) || 0]));

/** A month's spending as [category id, amount], largest first, adding up to budgetHistoryData's `spent`; "" is no category. */
export function spentByCategory(budget, month) {
  const known = new Set((budget.categories || []).map((c) => c.id));
  const by = new Map();
  for (const tx of budget.transactions || []) {
    if (String(tx.date || "").slice(0, 7) !== month) continue;
    for (const [id, n] of spentLines(tx)) by.set(known.has(id) ? id : "", (by.get(known.has(id) ? id : "") || 0) + n);
  }
  return [...by].map(([id, n]) => [id, round2(n)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
}

/**
 * One row per month. Starting balances are money you already had, not income or spending, so they stay out of
 * Income and Spent; the money an account started with shows on its own as `starting`.
 */
export function budgetHistoryData(budget, today = monthKey()) {
  const start = budgetStart(budget) || today;
  const end = [furthestMonth(budget, today), today].sort().pop();
  const months = [];
  let mk = start;
  let guard = 0;
  while (mk <= end && guard < 600) {
    months.push(mk);
    mk = nextMonth(mk);
    guard++;
  }
  const mb = budget.monthlyBudgets || {};
  const inf = inflowsOf(budget);
  const cards = new Set((budget.creditCards || []).map((c) => c.id));
  const starting = {};
  const spentBy = {};
  for (const tx of budget.transactions || []) {
    if (!tx.date) continue;
    const mk = tx.date.slice(0, 7);
    if (tx.subtype === "starting_balance") {
      if (!cards.has(tx.accountId) && tx.type === "income") starting[mk] = (starting[mk] || 0) + Math.abs(Number(tx.amount) || 0);
      continue;
    }
    for (const [, n] of spentLines(tx)) spentBy[mk] = (spentBy[mk] || 0) + n;
  }
  return months.map((mk) => {
    const start = round2(starting[mk] || 0);
    const income = round2(Number(inf[mk] || 0) - start);
    const budgeted = Object.values(mb[mk] || {}).reduce((s, v) => s + Number(v || 0), 0);
    const spent = round2(spentBy[mk] || 0);
    const trulyFree = readyToAssign(budget, mk, mb, inf, today);
    return { month: mk, label: monthLabelShort(mk), income, budgeted, spent, trulyFree, starting: start };
  });
}

export const HISTORY_RANGES = [["6", "6M"], ["12", "1Y"], ["24", "2Y"], ["all", "All"]];

/**
 * The months the chart shows: the last `range` months up to today, plus any future months already planned.
 * By "year", each bar is a calendar year: the `sum` fields add up; the `last` field is the year's last month.
 */
export function historyView(series, { range = "12", by = "month", today = monthKey(), sum = ["income", "budgeted", "spent"], last = "trulyFree" } = {}) {
  let rows = series;
  if (range !== "all") {
    const n = Number(range) || 12;
    let from = today;
    for (let i = 1; i < n; i++) from = prevMonth(from);
    rows = series.filter((r) => r.month >= from);
  }
  if (by !== "year") {
    return rows.map((r, i) => ({ ...r, label: monthShortName(r.month, i === 0 || r.month.endsWith("-01")) }));
  }
  const years = [];
  for (const r of rows) {
    const y = r.month.slice(0, 4);
    let g = years[years.length - 1];
    if (!g || g.year !== y) {
      g = { year: y, month: r.month, label: y, [last]: 0 };
      for (const k of sum) g[k] = 0;
      years.push(g);
    }
    for (const k of sum) g[k] += Number(r[k]) || 0;
    g[last] = r[last];
    g.month = r.month;
  }
  return years.map((g) => {
    const out = { ...g };
    for (const k of sum) out[k] = round2(g[k]);
    return out;
  });
}

function monthShortName(mk, withYear) {
  const [y, m] = mk.split("-").map(Number);
  const name = new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short" });
  return withYear ? `${name} ’${String(y).slice(2)}` : name;
}

function niceAxisStep(span, intervals) {
  const raw = Math.max(span, 1) / intervals;
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  const frac = raw / base;
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
  return nice * base;
}

function nextNiceStep(step) {
  const exp = Math.floor(Math.log10(step));
  const base = 10 ** exp;
  const frac = step / base;
  if (frac <= 1) return 2 * base;
  if (frac <= 2) return 5 * base;
  return 10 * base;
}

function historyChart(series, spec) {
  const [ka, kb] = spec.bars.map((b) => b[0]);
  const kl = spec.line?.[0];
  const lineOf = (s) => (kl ? s[kl] : 0);
  const W = 320, H = 200;
  const L = 40, R = 312, T = 8, B = 176;
  const plotW = R - L, plotH = B - T;
  const dataMin = Math.min(0, ...series.map(lineOf));
  const dataMax = Math.max(1, ...series.map((s) => Math.max(s[ka], s[kb], lineOf(s), 0)));
  let step = niceAxisStep(dataMax - dataMin, 4);
  let yMin = dataMin < 0 ? Math.floor(dataMin / step) * step : 0;
  let yMax = yMin + step * 4;
  while (yMax < dataMax) {
    step = nextNiceStep(step);
    yMin = dataMin < 0 ? Math.floor(dataMin / step) * step : 0;
    yMax = yMin + step * 4;
  }
  const span = yMax - yMin || 1;
  const y = (v) => B - ((v - yMin) / span) * plotH;
  const n = series.length;
  const slot = plotW / n;
  const barW = Math.min(14, slot * 0.28);
  const labelEvery = Math.max(1, Math.ceil(n / 6));
  const ticks = 4;
  const kids = [];
  for (let i = 0; i <= ticks; i++) {
    const val = yMin + (step * i);
    const yy = y(val);
    kids.push(svgEl("line", { x1: L, x2: R, y1: yy, y2: yy, stroke: "var(--line)", "stroke-width": "1", "stroke-dasharray": "3 3" }));
    kids.push(svgEl("text", { x: L - 4, y: yy + 3, "text-anchor": "end", "font-size": "10", fill: "var(--ink-2)", text: axisMoney(val) }));
  }
  if (yMin < -0.005) {
    const z = y(0);
    kids.push(svgEl("line", { x1: L, x2: R, y1: z, y2: z, stroke: "var(--ink-2)", "stroke-width": "1" }));
  }
  series.forEach((s, i) => {
    const cx = L + (i + 0.5) * slot;
    const iy = y(Math.max(0, s[ka]));
    const sy = y(Math.max(0, s[kb]));
    kids.push(svgEl("rect", { x: cx - barW - 1, y: iy, width: barW, height: Math.max(0, B - iy), fill: spec.bars[0][2] }));
    kids.push(svgEl("rect", { x: cx + 1, y: sy, width: barW, height: Math.max(0, B - sy), fill: spec.bars[1][2] }));
    // Only every few labels when there are many bars, always including the last one.
    if ((n - 1 - i) % labelEvery === 0) kids.push(svgEl("text", { x: cx, y: H - 8, "text-anchor": "middle", "font-size": "10", fill: "var(--ink-2)", text: s.label }));
  });
  if (kl) {
    const pts = series.map((s, i) => `${L + (i + 0.5) * slot},${y(s[kl])}`).join(" ");
    kids.push(svgEl("polyline", { points: pts, fill: "none", stroke: "var(--navy)", "stroke-width": "2", "stroke-linejoin": "round", "stroke-linecap": "round" }));
  }
  return svgEl("svg", {
    class: "hist-chart",
    viewBox: `0 0 ${W} ${H}`,
    width: "100%",
    height: "200",
    role: "img",
    "aria-label": `${spec.aria}: ${[...spec.bars.map((b) => b[1]), spec.line?.[1]].filter(Boolean).join(", ").toLowerCase()}`,
  }, ...kids);
}

/** What the whole-budget history shows. A category or group history passes its own spec (see cathistory.js). */
export const BUDGET_SPEC = {
  aria: "Budget history",
  bars: [["income", "Income", "var(--good)"], ["spent", "Spent", "var(--danger)"]],
  // Mick (Dec 14): the chart shows no "Left unassigned" line; each month's card still lists it.
  line: null,
  last: "trulyFree",
  sum: ["income", "budgeted", "spent"],
  card: (row) => ({
    head: ["Left unassigned ", fmt(row.trulyFree)],
    meta: [
      row.starting ? `Starting money: ${fmt(row.starting)}` : null,
      `Income: ${fmt(row.income)}`,
      `Assigned: ${fmt(row.budgeted)}`,
      `Spent: ${fmt(row.spent)}`,
    ],
  }),
};

/** A read-only month table, for a spec that lists its columns in `table`. */
function historyTable(rows, columns, today) {
  return h("table", { class: "hist-table" },
    h("thead", {}, h("tr", {}, h("th", { scope: "col", text: "Month" }), ...columns.map(([, text]) => h("th", { scope: "col", text })))),
    h("tbody", {}, ...rows.map((row) => h("tr", { class: row.month === today ? "today" : null },
      h("th", { scope: "row", text: monthLabel(row.month) }), ...columns.map(([key]) => h("td", { text: fmt(row[key]) }))))));
}

/** Range and Month/Year tabs, the chart, its legend and one card per month (or a table). The tab choices are shared by every history and saved on this device. */
export function historyPanel(ctx, host, series, spec = BUDGET_SPEC, { before = null, after = null } = {}) {
  const today = monthKey();
  const ranges = HISTORY_RANGES.map(([v]) => v);
  let range = ranges.includes(ctx.ui.historyRange) ? ctx.ui.historyRange : "12";
  let by = ctx.ui.historyBy === "year" ? "year" : "month";
  const view = (opts) => historyView(series, { ...opts, today, sum: spec.sum, last: spec.last || spec.line?.[0] });
  const paint = () => {
    clear(host);
    before?.(host);
    const tabs = (opts, cur, set, label) => h("div", { class: "seg hist-seg", role: "tablist", "aria-label": label },
      ...opts.map(([v, text]) => h("button", {
        type: "button",
        role: "tab",
        class: `seg-btn${v === cur ? " on" : ""}`,
        "aria-selected": v === cur ? "true" : "false",
        text,
        onclick: () => { set(v); paint(); },
      })));
    host.append(h("div", { class: "hist-controls" },
      tabs(HISTORY_RANGES, range, (v) => { range = v; ctx.ui.historyRange = v; deviceSet("historyRange", v); }, "How far back"),
      tabs([["month", "Month"], ["year", "Year"]], by, (v) => { by = v; ctx.ui.historyBy = v; deviceSet("historyBy", v); }, "Group by"),
    ));
    const shown = view({ range, by });
    if (shown.length > 1) {
      host.append(
        h("div", { class: "hist-chart-wrap" }, historyChart(shown, spec)),
        h("div", { class: "legend" },
          ...spec.bars.map(([, text, color]) => h("span", {}, h("i", { style: `background:${color}` }), text)),
          spec.line ? h("span", {}, h("i", { style: "background:var(--navy)" }), by === "year" ? `${spec.line[1]} (year end)` : spec.line[1]) : null,
        ),
      );
    }
    after?.(host);
    if (spec.listTitle) host.append(h("div", { class: "cat-sheet-k", text: spec.listTitle }));
    const listed = [...view({ range, by: "month" })].reverse();
    if (spec.table) { host.append(historyTable(listed, spec.table, today)); return; }
    for (const row of listed) {
      const isToday = row.month === today;
      const c = spec.card(row);
      host.append(h("button", {
        class: "hist-card" + (isToday ? " today" : ""),
        type: "button",
        onclick: () => ctx.setMonth(row.month),
      },
        h("div", { class: "hist-card-h" },
          h("span", { text: monthLabel(row.month) + (isToday ? " (Today)" : "") }),
          h("span", { class: "hist-free" }, h("small", { class: "muted", text: c.head[0] }), c.head[1]),
        ),
        h("div", { class: "hist-card-meta" }, ...c.meta.filter(Boolean).map((t) => h("span", { text: t }))),
      ));
    }
  };
  if (ctx.ui.historyRange === undefined) {
    // First open since the app started: use the choice saved on this device.
    Promise.all([deviceGet("historyRange"), deviceGet("historyBy")]).then(([r, b]) => {
      ctx.ui.historyRange = ranges.includes(r) ? r : "12";
      ctx.ui.historyBy = b === "year" ? "year" : "month";
      if (ctx.ui.historyRange !== range || ctx.ui.historyBy !== by) { range = ctx.ui.historyRange; by = ctx.ui.historyBy; if (host.isConnected) paint(); }
    }).catch(() => {});
  }
  paint();
}

export function openHistory(ctx, startTab = "history") {
  const today = monthKey();
  let tab = startTab;
  const history = (pane) => historyPanel(ctx, pane, budgetHistoryData(ctx.budget(), today), BUDGET_SPEC, {
    before: (el) => {
      if (ctx.month !== today) el.append(btn(`📍 Jump to today (${monthLabelShort(today)})`, { kind: "primary", block: true, onClick: () => ctx.setMonth(today) }));
    },
  });
  const insights = (pane) => { clear(pane); renderInsights(pane, ctx, () => insights(pane)); };
  openSheet({
    title: "📈 Budget history",
    body: (host) => {
      const paint = () => {
        const pane = h("div");
        host.replaceChildren(h("div", { class: "cat-tabs", role: "tablist" }, ...[["history", "History"], ["insights", "Insights"]].map(([id, label]) =>
          h("button", { type: "button", role: "tab", "aria-selected": String(tab === id), class: tab === id ? "cat-tab on" : "cat-tab", text: label, onclick: () => { tab = id; paint(); } }))), pane);
        (tab === "insights" ? insights : history)(pane);
      };
      paint();
    },
  });
}
