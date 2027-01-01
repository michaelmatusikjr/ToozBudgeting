// Insights: days of buffer and age of money as trend charts over 6 or 12 months.
import { h } from "../ui.js";
import { insightSeries, bufferAt, leftOutSpends, enoughHistory, NEEDS_HISTORY, LARGE } from "../insights.js";
import { largeList, outList, alwaysList } from "./bufferlarge.js";
import { comingCard } from "./coming.js";
import { yearCards } from "./yearcard.js";
import { monthLabelShort } from "../util.js";

const NS = "http://www.w3.org/2000/svg";
const el = (name, attrs = {}) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; };
const W = 320, H = 130, PAD = { l: 34, r: 12, t: 10, b: 22 };

/** Line chart of [{ label, value }] (null values are gaps) with 3 value gridlines, the first and last label under it, and a dot on the newest (or on every point). */
export function lineChart(points, unit, { dots = 0, of = "months" } = {}) {
  const vals = points.map((p) => p.value).filter((v) => v != null);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "ins-chart", role: "img" });
  if (!vals.length) return svg;
  const top = niceMax(Math.max(...vals));
  const x = (i) => PAD.l + (points.length < 2 ? 0 : (i * (W - PAD.l - PAD.r)) / (points.length - 1));
  const y = (v) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  for (const f of [0, 0.5, 1]) {
    const gy = y(top * f);
    svg.append(el("line", { x1: PAD.l, x2: W - PAD.r, y1: gy, y2: gy, class: "ins-grid" }));
    const t = el("text", { x: PAD.l - 5, y: gy + 3, class: "ins-axis", "text-anchor": "end" });
    t.textContent = String(Math.round(top * f));
    svg.append(t);
  }
  const run = [];
  const flush = () => { if (run.length > 1) svg.append(el("polyline", { points: run.join(" "), class: "ins-line" })); run.length = 0; };
  points.forEach((p, i) => { if (p.value == null) flush(); else run.push(`${x(i).toFixed(1)},${y(p.value).toFixed(1)}`); });
  flush();
  const last = points.length - 1;
  if (dots) points.forEach((p, i) => { if (p.value != null && i !== last) svg.append(el("circle", { cx: x(i), cy: y(p.value), r: dots, class: "ins-pt" })); });
  if (points[last].value != null) svg.append(el("circle", { cx: x(last), cy: y(points[last].value), r: 4, class: "ins-dot" }));
  for (const [i, anchor] of [[0, "start"], [last, "end"]]) {
    const t = el("text", { x: i === 0 ? PAD.l : W - PAD.r, y: H - 5, class: "ins-axis", "text-anchor": anchor });
    t.textContent = points[i].label;
    svg.append(t);
  }
  svg.setAttribute("aria-label", `${unit} over ${points.length} ${of}, now ${points[last].value == null ? "no data" : Math.round(points[last].value)}`);
  return svg;
}

function niceMax(v) {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 5, 10].map((m) => m * p).find((c) => c >= v * 1.05) || v;
}

function card(title, blurb, all, key, unit, today) {
  // Days of buffer count whole days only, as the Guide does.
  const whole = (v) => (v == null ? null : key === "buffer" ? Math.floor(v) : v);
  const series = all.map((p) => ({ month: p.month, value: whole(p[key]) }));
  const now = today === undefined ? series.at(-1).value : whole(today);
  const before = series.at(today === undefined ? -2 : -1)?.value ?? null;
  const delta = now != null && before != null ? Math.round(now - before) : null;
  return h("section", { class: "ins-card" },
    h("div", { class: "ins-head" },
      h("h2", { class: "ins-title", text: title }),
      h("div", { class: "ins-now" }, h("strong", { text: now == null ? "No data yet" : `${Math.round(now)} ${unit}` }),
        delta == null || delta === 0 ? null : h("span", { class: `ins-delta ${delta > 0 ? "up" : "down"}`, text: `${delta > 0 ? "+" : "−"}${Math.abs(delta)} ${today === undefined ? "since last month" : "since the 1st"}` }))),
    h("p", { class: "hint", text: blurb }),
    lineChart(series.map((p) => ({ label: monthLabelShort(p.month), value: p.value })), unit),
  );
}

function fold(ctx, repaint, key, label, list) {
  const open = ctx.ui.insFold === key;
  return h("div", { class: "ins-fold" },
    h("button", { type: "button", class: "ins-link", "aria-expanded": String(open), text: label, onclick: () => { ctx.ui.insFold = open ? "" : key; repaint(); } }),
    ...(open ? list(ctx, repaint) : []));
}

const answeredIn = new WeakMap();

export function renderInsights(root, ctx, repaint) {
  const range = ctx.ui.insRange || 12;
  const series = insightSeries(ctx.budget(), undefined, range);
  const seg = h("div", { class: "ins-seg", role: "group", "aria-label": "Range" },
    ...[6, 12].map((n) => h("button", { type: "button", class: range === n ? "on" : "", "aria-pressed": String(range === n), text: `${n} months`, onclick: () => { ctx.ui.insRange = n; repaint(); } })));
  const ready = enoughHistory(ctx.budget());
  root.append(...[
    comingCard(ctx),
    yearCards(ctx),
    ready ? h("div", { class: "ins-top" }, seg) : h("section", { class: "ins-card" }, h("h2", { class: "ins-title", text: "Trends" }), h("p", { class: "hint", text: NEEDS_HISTORY })),
    ready && card("Days of buffer", "How many days your cash accounts would last at your spending over the last 90 days. Credit card balances are not subtracted. The chart shows the 1st of each month.", series, "buffer", "days", bufferAt(ctx.budget()).buffer),
    h("section", { class: "ins-card" },
      h("h2", { class: "ins-title", text: "Large purchases" }),
      h("p", { class: "hint", text: `Over $${LARGE} in the last 90 days, not answered yet. Leave out the one-time ones you wouldn't make with no income.` }),
      ...largeList(ctx, repaint, answeredIn.get(root) || answeredIn.set(root, new Set()).get(root)),
      fold(ctx, repaint, "out", `Left out of buffer (${leftOutSpends(ctx.budget()).length})`, outList),
      fold(ctx, repaint, "always", "Categories always counted", alwaysList)),
    ready && card("Age of money", "How old the money was when you spent it, averaged over your last 10 spends. Older is better: it means you spend last month's income, not this week's.", series, "age", "days"),
  ].filter(Boolean));
}
