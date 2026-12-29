import { app, run, sample } from "../lib.mjs"; import { small, plus, M0 } from "../small.mjs";
await run({
  // goals in the Guide without an amount
  ggoal: async (n) => { const s = await app(n, { budget: small() }); await s.to({ id: "cedit", cat: "gas" }); await s.tap("Goal"); await s.tap("Total by a month"); await s.look("1"); await s.tap("Save").catch(() => {}); await s.look("2"); },
  gname: async (n) => { const s = await app(n, { budget: small() }); await s.tap("Plan my money"); await s.tap("Categories and goals"); await s.tap("New category"); await s.look("1"); await s.tap("css=.gd input"); await s.type("Crème brûlée"); await s.look("2"); await s.tap("Next").catch(() => {}); await s.look("3"); },
  fullgoal: async (n) => { const s = await app(n, { budget: small(), full: true }); await s.tap("Gas"); await s.tap("css=.cat-tab", 2); await s.tap("Total by a month"); await s.ev(() => document.querySelectorAll(".pin-actions button")[1].click()); await s.wait(); await s.look("saved"); await s.tap("Gas"); await s.look("open"); console.log(JSON.stringify((await s.budget()).categories.find((c) => c.id === "gas").goal)); },
  tz: async (n) => { const s = await app(n, { budget: small(), full: true }); await s.go("transactions"); await s.ev(async () => { const { ctx } = await import("./js/app.js"); (await import("./js/views/transactions/filtersheet.js")).openTxFilters(ctx); }); await s.wait(); await s.tap("All types"); await s.look("types"); },
}, 4);
