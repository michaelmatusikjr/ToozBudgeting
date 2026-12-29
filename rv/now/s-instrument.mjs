import { app, run } from "../lib.mjs"; import { long, CARDS } from "../long.mjs";
const all = Object.keys(CARDS((long()).budgets[0])); const parts = [0, 1, 2, 3]; 
await run(Object.fromEntries(parts.map((p) => ["instrument" + p, async (n) => { const s = await app(n, { look: "instrument", budget: long() }); const cards = CARDS(await s.budget()); for (const k of all.filter((_, i) => i % 4 === p)) { await s.start(); if (cards[k]) await s.to(cards[k]).catch((e) => console.log(n, k, e.message.slice(0, 100))); const f = await s.shot(k); await s.audit(k); } }])), 4);
