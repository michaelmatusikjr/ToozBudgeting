import { app, run } from "../lib.mjs"; import { U, M0 } from "../small.mjs";
const pm = U.prevMonth(M0); const N = (t) => Number(t.replace(/[^\d.-]/g, "")); const src = { N: N.toString() };
const hist = async (s) => { await s.ev(async () => { const { ctx } = await import("./js/app.js"); (await import("./js/views/budget/history.js")).openHistory(ctx); }); await s.wait(); };
const full = (s, kind) => s.ev((kind) => {
  const num = (t) => Number(t.replace(/[^\d.-]/g, "")); const usd = (n) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
  const cards = [...document.querySelectorAll(".hist-card")]; const now = cards.findIndex((c) => c.classList.contains("today"));
  cards.forEach((c, i) => { const f = c.querySelector(".hist-free"); const [inc, , out] = [...c.querySelectorAll(".hist-card-meta span")].filter((e) => !/Starting/.test(e.textContent)).map((e) => num(e.textContent.split(":")[1]));
    if (i === now) { f.firstChild.textContent = "Ready to Assign "; f.lastChild.textContent = "$21,258.04"; if (kind === "B") { /* this month isn't over */ } }
    else if (kind === "A" || i < now) f.remove(); else { f.firstChild.textContent = inc >= out ? "Kept " : "Short "; f.lastChild.textContent = usd(Math.abs(inc - out)); } });
}, kind);
const list = (s, kind, pm) => s.ev(async ([kind]) => {
  const { ctx } = await import("./js/app.js"); const { budgetHistoryData } = await import("./js/views/budget/history.js"); const { fmt } = await import("./js/util.js"); const { monthLabel } = await import("./js/util.js");
  const rows = Object.fromEntries(budgetHistoryData(ctx.budget()).map((r) => [monthLabel(r.month), r]));
  document.querySelector(".gd-say").textContent = kind === "A" ? "What you spent each month." : "What you spent and kept each month.";
  for (const b of document.querySelectorAll(".gd-row")) { const t = b.querySelector("small"); if (!t || /This month/.test(t.textContent)) continue; const r = rows[b.querySelector("b").textContent]; if (kind === "A") t.remove(); else t.textContent = `${r.income >= r.spent ? "Kept" : "Short"} ${fmt(Math.abs(r.income - r.spent))}`; }
}, [kind, pm]);
const month = (s, kind, pm) => s.ev(async ([kind, pm]) => {
  const { ctx } = await import("./js/app.js"); const { budgetHistoryData } = await import("./js/views/budget/history.js"); const { fmt } = await import("./js/util.js");
  const r = budgetHistoryData(ctx.budget()).find((x) => x.month === pm); const f = [...document.querySelectorAll(".gd-fact")].find((e) => /Left unassigned/.test(e.textContent));
  if (!f) return console.log("NO FACT"); if (kind === "A") f.remove(); else { f.querySelector("span").textContent = "Kept"; f.querySelector("b").textContent = fmt(r.income - r.spent); }
}, [kind, pm]);
const guide = (kind) => async (n) => { const s = await app(n, {}); await s.to("past"); if (kind) await list(s, kind, pm); await s.look("list"); await s.to({ id: "pastmonth", month: pm }); if (kind) await month(s, kind, pm); await s.look("month"); };
await run({
  N16full: async (n) => { const s = await app(n, { full: true }); await hist(s); await s.look("today"); await full(s, "A"); await s.look("A"); },
  N16fullB: async (n) => { const s = await app(n, { full: true }); await hist(s); await full(s, "B"); await s.look("B"); },
  N16gt: guide(""), N16gA: guide("A"), N16gB: guide("B"),
}, 5);
