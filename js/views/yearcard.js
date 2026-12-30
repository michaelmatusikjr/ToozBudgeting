// Your year, in Insights: twelve months on top, categories below. A tap narrows to one month or opens a category's months.
import { h, toast } from "../ui.js";
import { monthSpan, yearCsv, yearView, yearsOf } from "../year.js";
import { fmt, monthKey, monthLabel, round2 } from "../util.js";
import { triggerDownload } from "./activity.js";

const NS = "http://www.w3.org/2000/svg";
const el = (name, attrs, text) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; };
export const whole = (n) => fmt(Math.round(n)).replace(/\.00$/, "");
const SHOWN = 10;

export const yearFigures = (v) => h("div", { class: "yr-three" }, ...[["Came in", v.income], ["Spent", v.spent], v.kept < -0.5 ? ["Over", -v.kept] : ["Kept", v.kept]].map(([k, n]) =>
  h("div", {}, h("small", { text: k }), h("b", { class: k === "Over" ? "cmg-bad" : "", text: whole(n) }))));

const nice = (n) => { const p = 10 ** Math.floor(Math.log10(Math.max(n, 1))); return [1, 2, 4, 5, 8, 10].map((m) => m * p).find((c) => c >= n); };
const axis = (n) => (n >= 1000 ? `$${round2(n / 1000)}k` : `$${n}`);

/** A bar for what each month spent and a line for what came in; every month is a button. */
function chart(v, month, pick) {
  const W = 320, H = 136, B = 114, L = 32, T = 6;
  const top = nice(Math.max(1, ...v.rows.map((r) => Math.max(r.income, r.spent))));
  const y = (n) => B - (Math.max(0, n) / top) * (B - T);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "yr-chart", role: "group", "aria-label": `${v.year} by month` });
  for (const n of [0, top / 2, top]) svg.append(el("line", { x1: L, x2: W, y1: y(n), y2: y(n), class: "ins-grid" }), el("text", { x: L - 4, y: y(n) + 3, "text-anchor": "end", class: "ins-axis" }, axis(n)));
  const slot = (W - L) / 12, w = slot - 7;
  for (let i = 0; i < 12; i++) {
    const mk = `${v.year}-${String(i + 1).padStart(2, "0")}`;
    const r = v.rows.find((x) => x.month === mk);
    const x = L + i * slot + 3.5, on = mk === month;
    const label = el("text", { x: x + w / 2, y: H - 6, "text-anchor": "middle", class: on ? "ins-axis on" : "ins-axis" }, "JFMAMJJASOND"[i]);
    if (!r) { svg.append(label); continue; }
    const g = el("g", { class: "yr-month", role: "button", tabindex: "0", "aria-pressed": on, "aria-label": `${monthLabel(mk)}: ${whole(r.spent)} spent, ${whole(r.income)} came in` });
    if (on) g.append(el("rect", { x: x - 3, y: 0, width: w + 6, height: H, rx: 5, class: "yr-on" }));
    const h1 = B - y(r.spent), c = Math.min(3, h1);
    if (h1 > 0.5) g.append(el("path", { d: `M${x} ${B}v${-(h1 - c)}q0 ${-c} ${c} ${-c}h${w - 2 * c}q${c} 0 ${c} ${c}v${h1 - c}z`, class: "yr-bar" }));
    if (r.income > 0) g.append(el("rect", { x: x - 2, y: y(r.income) - 1.25, width: w + 4, height: 2.5, rx: 1.25, class: "yr-in" }));
    g.append(label, el("rect", { x: x - 3.5, y: 0, width: slot, height: H, class: "yr-hit" }));
    const go = () => pick(on ? "" : mk);
    g.addEventListener("click", go);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    svg.append(g);
  }
  return svg;
}

const change = (c) => (c.more == null ? "" : Math.abs(c.more) < 0.5 ? "same" : `${whole(Math.abs(c.more))} ${c.more > 0 ? "more" : "less"}`);
const shortMonth = (mk) => monthLabel(mk).slice(0, 3);

function save(v) {
  triggerDownload(new Blob([`\uFEFF${yearCsv(v)}`], { type: "text/csv" }), `ToozBudget ${v.year}.csv`);
  toast(`Saved ${v.year} as a spreadsheet`);
}

function row(ctx, v, c, month, repaint) {
  const open = ctx.ui.yearCat === c.id && !month;
  const under = [c.archived && "Archived", !month && c.avg != null && `${whole(c.avg)} a month`].filter(Boolean).join(" · ");
  const cells = [h("span", {}, c.name, under ? h("small", { text: under }) : null), h("span", { text: month ? "" : change(c) }), h("b", { text: whole(month ? c.months[month] || 0 : c.total) })];
  if (month) return h("div", { class: "yr-row" }, ...cells);
  return h("div", { class: "yr-cat" },
    h("button", { type: "button", class: "yr-row", "aria-expanded": String(open), onclick: () => { ctx.ui.yearCat = open ? null : c.id; repaint(); } }, ...cells),
    open ? h("div", { class: "yr-months" }, ...v.rows.map((r) => h("div", {}, h("small", { text: shortMonth(r.month) }), h("span", { text: whole(c.months[r.month] || 0) })))) : null);
}

/** Both cards; empty until there is a month to show. */
export function yearCards(ctx) {
  const host = h("div");
  const paint = () => host.replaceChildren(...cards(ctx, paint).filter(Boolean));
  paint();
  return host;
}

function cards(ctx, repaint) {
  const budget = ctx.budget();
  const years = yearsOf(budget);
  if (!years.length) return [];
  const year = years.includes(ctx.ui.yearShown) ? ctx.ui.yearShown : years.at(-1);
  const v = yearView(budget, year);
  const month = v.rows.some((r) => r.month === ctx.ui.yearMonth) ? ctx.ui.yearMonth : "";
  const set = (patch) => { Object.assign(ctx.ui, patch); repaint(); };
  const i = years.indexOf(year);
  const arrow = (to, text, label) => h("button", { type: "button", "aria-label": label, disabled: !years[to], text, onclick: () => set({ yearShown: years[to], yearMonth: "", yearCat: null }) });
  const one = month && v.rows.find((r) => r.month === month);
  const listed = month ? v.cats.filter((c) => c.months[month]).sort((a, b) => b.months[month] - a.months[month]) : v.cats;
  const all = ctx.ui.yearAll || listed.length <= SHOWN + 1;
  const now = monthKey();
  return [
    h("section", { class: "ins-card" },
      h("div", { class: "yr-head" }, h("h2", { text: one ? monthLabel(month) : `Your ${year}` }), h("div", { class: "yr-step" }, arrow(i - 1, "‹", "Earlier year"), h("b", { text: year }), arrow(i + 1, "›", "Later year"))),
      yearFigures(one ? { income: one.income, spent: one.spent, kept: round2(one.income - one.spent) } : v),
      chart(v, month, (m) => set({ yearMonth: m })),
      h("div", { class: "yr-key" }, h("span", {}, h("i", { class: "yr-k1" }), "Spent"), h("span", {}, h("i", { class: "yr-k2" }), "Came in"),
        one ? h("button", { type: "button", class: "ins-link", text: "Whole year", onclick: () => set({ yearMonth: "" }) }) : h("small", { text: "Tap a month to see only it" }))),
    listed.length ? h("section", { class: "ins-card" },
      month ? null : h("p", { class: "hint", text: v.avgMonths.length ? `“A month” is the average of ${monthSpan(v.avgMonths)}. Tap a category for its months.` : `Averages start when ${monthLabel(now).split(" ")[0]} is over. Tap a category for its months.` }),
      h("div", { class: "yr-row yr-th" }, h("span", { text: "Category" }), h("span", { text: !month && v.compared ? `Against ${Number(year) - 1}` : "" }), h("span", { text: month ? monthLabel(month).split(" ")[0] : `${year === now.slice(0, 4) ? `${year} so far` : `All of ${year}`}` })),
      ...(all ? listed : listed.slice(0, SHOWN)).map((c) => row(ctx, v, c, month, repaint)),
      h("div", { class: "yr-links" }, listed.length > SHOWN + 1 ? h("button", { type: "button", class: "ins-link", text: all ? "Show fewer" : `Show all ${listed.length}`, onclick: () => set({ yearAll: !all }) }) : h("span"),
        h("button", { type: "button", class: "ins-link", text: "Save as a spreadsheet", onclick: () => save(v) }))) : null,
  ];
}
