import { app, run } from "../lib.mjs"; import { small, U, M0 } from "../small.mjs";
const pm = U.prevMonth(M0); const d = (m, day) => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth() - m, day, 12).toLocaleDateString("en-CA"); };
const B = () => small((x) => { x.up((b) => ({ ...b, monthlyBudgets: {}, transactions: b.transactions.map((t) => ({ ...t, date: d(1, 1), reconciled: true })) })); x.assign("groc", 1500, pm); x.assign("gas", 200, pm); });
const text = (s, pairs) => s.ev((pairs) => { for (const [a, b] of pairs) { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n, hit = false; while ((n = w.nextNode())) if (n.data.trim() === a && n.parentElement.getClientRects().length) { n.data = b; hit = true; break; } if (!hit) console.log("NO TEXT " + a); } }, pairs);
await run({
  N18: async (n) => { const s = await app(n, { budget: B() }); const acc = (await s.budget()).accounts.find((a) => a.name === "Savings").id; await s.to({ id: "aclose", acc, action: "archive" }); await s.look("today");
    await text(s, [["Move it back to Ready to Assign, or to another account.", "Still have the money? Transfer it. Your categories stay the same."], ["Transfer it", "Transfer it"], ["Or take it back from your budget", "Or the money is gone. Pick what it comes out of"]]);
    await s.ev(() => { const r = document.querySelector(".gd-tick"); let last = r; for (const [a, m] of [["Groceries", "$1,500.00"], ["Gas", "$200.00"]]) { const c = r.cloneNode(true); const g = c.querySelector(".gd-grow"); g.firstChild.textContent = a; g.querySelector("small").textContent = `${m} available`; last.after(c); last = c; } const sm = r.querySelector("small"); sm.textContent = sm.textContent.replace("Current · ", "").replace("unspent", "available"); });
    await s.look("after"); },
}, 1);
