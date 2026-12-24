# Hand-offs (Ask someone), 1.79.0 and server 2.9.0

Mickey asked (Dec 23) to hand tasks to household members; picked "Any alert" (every fix-now item).

- Record kind `ask` (in `budget.asks`, synced like the rest; no D1 migration): `{id, key, from, fromName, to, toName, note, title, status, at}`. `status`: open, done, back, canceled.
- `key` names the item: `tx:<id>`, `over:<month>:<categoryId>`, or the alert's own id. An ask shows only while its item still needs doing (`liveTargets` in `js/asks.js`), and the edit that clears the item marks it done (`autoClose`, run in `ctx.commit`; bank imports excluded).
- Who: anyone with access to the budget for a category; Budget owners for everything else. A Spender asked about a transaction may set its category only (checked in `js/spender.js` and `worker-bank/src/roles.js`).
- Screens: `js/views/asks.js` (picker, "Ask someone" line), `js/app/answer.js` (answering with the Guide tab off), the Guide review card (`js/guided/review.js`).
- Server: `worker-bank/src/asks.js`: `GET /budgets/:id/askable`, checks new asks, sends a push when asked, done or sent back (respects a person's pause). Tapping it opens `#ask/<budget>/<key>`.
- Not offered for "when you have time" alerts (reconcile, payee merge, ran over 3 months).
- 2.32.1, server 2.11.2 (Dec 24): Mickey got two notices on the iPhone for one completed hand-off. Worker logs showed one push request and there was one iPhone sign-up, so the cause is unconfirmed. `sw.js` now closes an earlier notice with the same tag, and the Worker logs `ask_push <tag> <sign-up> <status>` for each send (Workers logs).
- 2.32.3, server 2.11.3 (Dec 24): the "needs your help" notice had never been sent. A new ask is rewritten with server names (`overridden`), which left it out of `landed` in `sync.js`, so `notifyAsks` never saw it. The Guide review also hid items I had asked about; it now keeps them, marked "Asked <name>" like the full app.
