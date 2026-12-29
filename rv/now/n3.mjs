import { app, run } from "../lib.mjs"; import { small } from "../small.mjs";
const d = (m, day) => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth() - m, day, 12).toLocaleDateString("en-CA"); };
const B = () => small((x) => { x.up((b) => ({ ...b, monthlyBudgets: {}, transactions: b.transactions.map((t) => ({ ...t, date: d(3, 1) })) })); const buy = (m, payee, amount, categoryId) => x.add({ date: d(m, 10), payee, amount, accountId: x.id("Checking"), categoryId, type: "expense" }); buy(3, "Shell", 40, "gas"); buy(1, "Kroger", 55, "groc"); buy(0, "Chipotle", 20, "dine"); });
await run({
  N19: async (n) => { const s = await app(n, { budget: B() }); await s.look("start"); await s.tap("Needs you"); await s.look("today");
    await s.ev(() => { const q = (t) => [...document.querySelectorAll("p, h1")].find((e) => t.test(e.textContent) && e.getClientRects().length); const k = q(/^Overspent in/i), t = [...document.querySelectorAll(".gd h1")].filter((e) => e.getClientRects().length).at(-1), a = q(/over$/);
      k.textContent = "Overspent"; t.textContent = "3 categories"; a.textContent = "$115.00 over"; const box = document.createElement("div"); box.style.cssText = "margin:4px 0 18px"; for (const [c, w, m] of [["Gas", "Since September", "$40.00"], ["Groceries", "Since November", "$55.00"], ["Dining Out", "This month", "$20.00"]]) { const r = document.createElement("div"); r.className = "gd-row"; r.style.cssText = "display:flex;justify-content:space-between;align-items:center"; r.innerHTML = `<span><b>${c}</b><small>${w}</small></span><span class="gd-amt">${m}</span>`; box.append(r); } a.after(box); });
    await s.look("after"); await s.tap("Cover it"); await s.look("cover"); },
}, 1);
