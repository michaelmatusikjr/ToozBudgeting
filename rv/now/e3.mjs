import { app, run, sample } from "../lib.mjs"; import { small, plus } from "../small.mjs";
await run({
  // month end and leap day
  leap: async (n) => { const s = await app(n, { now: "2028-02-29T21:30:00-06:00" }); await s.look("start"); await s.to({ id: "past" }); await s.look("past"); },
  jan1: async (n) => { const s = await app(n, { now: "2027-01-01T00:05:00-06:00", budget: small() }); await s.look("start"); await s.tap("Check the budget"); await s.look("spend"); await s.tap("css=.gd [aria-label*=\"revious\"]").catch(() => {}); await s.look("prev"); },
  land: async (n) => { const s = await app(n, { w: 852, h: 393, bottom: 21 }); await s.look("start"); await s.tap("I bought something"); await s.look("amt"); await s.pad("1200"); await s.look("payee"); await s.start(); await s.tap("Trends"); await s.look("trends"); },
  landf: async (n) => { const s = await app(n, { w: 852, h: 393, bottom: 21, full: true }); await s.look("bud"); await s.ev(async () => { const { ctx } = await import("./js/app.js"); (await import("./js/views/transactions/edit.js")).openTx(ctx); }); await s.wait(); await s.look("tx"); },
}, 4);
