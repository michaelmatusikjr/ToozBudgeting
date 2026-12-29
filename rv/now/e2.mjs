import { app, run, sample } from "../lib.mjs"; import { small, plus } from "../small.mjs";
await run({
  // undo tap on Start after a purchase, in each look
  ...Object.fromEntries(["atelier", "bank", "glass", "instrument", "stack"].map((look) => ["und" + look, async (n) => { const s = await app(n, { look, budget: small((x) => { x.add({ payee: "Kroger", amount: 40, accountId: x.id("Visa"), categoryId: "groc", type: "expense" }); }) }); await s.tap("I bought something"); await s.pad("1850"); await s.tap("Kroger"); await s.shot("chk"); await s.tap("Save"); await s.look("start"); const n0 = (await s.budget()).transactions.length; const p = await s.find("Recent activity"); console.log(n, "recent", JSON.stringify(p)); await s.page.touchscreen.tap(p.x, p.y); await s.wait(900); await s.look("tapped"); console.log(n, "entries", n0, "->", (await s.budget()).transactions.length); }])),
}, 5);
