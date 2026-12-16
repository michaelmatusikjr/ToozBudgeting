# Demo budget

Settings › Budgets › **Open demo** (1.52.0, Dec 16). A showcase budget for about $100,000 a year: 25 categories with goals, two cards, checking and savings, 250 to 320 transactions over the last 4 months, built by `js/demo/data.js` (fixed seed, dated to end today).

- Memory only: `ctx.demo` swaps `ctx.state` for the demo; `setSaveBlocked(true)` in `js/store.js` makes `saveState` do nothing, so the device database and the server never see it. A reload brings the real budgets back.
- Household changes arriving during the demo go to `ctx.realState` and show after **Exit demo**.
- The strip under the header (`demoBar` in `js/demo.js`) shows DEMO and Exit demo.
- Bank sync, Plaid and household screens are untouched; they should not be used inside the demo.
- Test: `tests/demo.test.mjs` (no overspent category, Ready to Assign about $226, on any date).
- 2026-12-16 (1.52.1): enterDemo runs the demo through normalizeBudget (same loader as real budgets); test keeps it a fixed point. The demo uses the real budget screen code, so only data can differ.
