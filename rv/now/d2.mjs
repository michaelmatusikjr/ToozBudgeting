import { app, run, sample } from "../lib.mjs"; import { small } from "../small.mjs";
await run({
  move: async (n) => { const s = await app(n, {}); await s.tap("Plan my money"); await s.tap("Move or assign money"); await s.look("1"); await s.audit("1"); },
  cover: async (n) => { const s = await app(n, {}); await s.tap("Check the budget"); await s.tap("Rent / Mortgage"); await s.look("cat"); await s.tap("Cover it"); await s.look("cover"); },
  put: async (n) => { const s = await app(n, {}); await s.tap("Check the budget"); await s.tap("Electric"); await s.tap("Put money here"); await s.look("put"); await s.start(); await s.tap("Check the budget"); await s.tap("Electric"); await s.tap("Take money out"); await s.look("take"); },
  recon: async (n) => { const s = await app(n, {}); await s.tap("My accounts"); await s.tap("Chase Checking"); await s.tap("Reconcile"); await s.look("rec"); await s.tap("Bank says"); await s.pad("1800000"); await s.look("typed"); await s.tap("Finish").catch(() => {}); await s.look("fin"); },
}, 4);
