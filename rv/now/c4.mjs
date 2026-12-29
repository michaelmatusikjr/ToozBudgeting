import { app, run, sample, cat, acc } from "../lib.mjs"; import { small, plus, T } from "../small.mjs";
await run({
  future: async (n) => { const s = await app(n, { budget: small((x) => { x.add({ date: plus(3), payee: "Landlord", amount: 1200, accountId: x.id("Checking"), categoryId: "rent", type: "expense" }); }) }); await s.look("start"); await s.logSum(); await s.tap("My accounts"); await s.look("accts"); await s.tap("Checking"); await s.look("chk"); await s.tap("Reconcile"); await s.look("rec"); await s.start(); await s.tap("Recent activity"); await s.look("recent"); },
  goal0: async (n) => { const s = await app(n, { budget: small() }); await s.to({ id: "cedit", cat: "gas" }); await s.tap("Goal"); await s.look("goal"); await s.tap("Total by a month").catch(() => {}); await s.look("date"); },
  goalfull: async (n) => { const s = await app(n, { budget: small(), full: true }); await s.go("budget"); await s.tap("Gas"); await s.tap("Settings", 0).catch(() => {}); await s.look("set"); await s.tap("Total by a month"); await s.look("date"); await s.tap("Save"); await s.look("saved"); },
}, 3);
