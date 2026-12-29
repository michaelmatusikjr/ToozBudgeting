import { app, run, sample, LOOKS } from "../lib.mjs";
await run({
  ...Object.fromEntries(LOOKS.map((look) => [`start-${look}`, async (n) => { const s = await app(n, { look }); await s.look("start"); await s.tap("Check the budget"); await s.look("spend"); await s.start(); await s.tap("Plan my money"); await s.look("plan"); }])),
  full: async (n) => { const s = await app(n, { full: true }); for (const v of ["budget", "accounts", "transactions", "settings"]) { await s.go(v); await s.look(v); } await s.logSum(); },
});
