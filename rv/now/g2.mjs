import { app, run, sample } from "../lib.mjs"; import { small, plus } from "../small.mjs";
await run({
  massign: async (n) => { const s = await app(n, {}); await s.tap("Plan my money"); await s.look("plan"); await s.tap("Past months"); await s.tap("November 2026"); await s.tap("Change what was assigned"); await s.tap("Dining Out"); await s.look("pad"); await s.pad("3000000"); await s.look("after"); await s.start(); await s.look("start"); await s.logSum(); },
  auto: async (n) => { const s = await app(n, {}); await s.tap("Plan my money"); await s.tap("Move or assign money"); await s.tap("Ready to Assign"); await s.look("rta"); await s.tap("Auto").catch(() => {}); await s.look("auto"); },
  lookcl: async (n) => { const s = await app(n, {}); await s.tap("Check the budget"); await s.tap("Groceries"); await s.tap("Look closer"); await s.look("lc"); await s.tap("css=.cat-tab", 1); await s.look("lch"); await s.tap("css=.cat-tab", 2); await s.look("lcs"); },
  group: async (n) => { const s = await app(n, {}); await s.tap("Search"); await s.type("food"); await s.look("srch"); await s.tap("Food & Dining"); await s.look("grp"); },
  income: async (n) => { const s = await app(n, {}); await s.tap("Money came in"); await s.tap("Income"); await s.pad("150000"); await s.look("who"); await s.tap("css=.gd input"); await s.type("acme"); await s.tap("Acme Corp Payroll"); await s.look("chk"); await s.tap("Save"); await s.look("saved"); },
}, 5);
