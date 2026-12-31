# Handoff: current state and where the notes are

The app is live from `main` (GitHub Pages), the Worker `toozbudgeting-bank` is live, and the YNAB data is loaded. Live deploys, migrations and D1 changes still need Mickey's OK each time.

## Topic files (open only the one you need)
- `docs/money-rules.md`: credit-card and Ready to Assign rules, what matches YNAB. Binding for `js/calc.js` and `js/mutate.js`.
- `docs/features-1.7-1.13.md`: where each feature's code lives (Transactions, swipes, action wheel, themes, What's new, auto-update).
- `docs/notifications.md`: bank transaction push notifications (Worker and app); the "ran over 3 months" category alert.
- `docs/reviews-incidents.md`: Dec 4–5 adversarial reviews, the Matusik re-upload, the D1 free-tier limit.
- `docs/go-live.md`: go-live history and the YNAB import file (finished).
- `docs/hide-amounts.md`: hide-all-amounts mode (Settings tab long-press / right-click).
- `docs/ynab-import.md`: loading YNAB from a start month into a new test budget (Actions › Import YNAB).
- `docs/ui-review-fixes.md`: the Dec 14 build of the 42 UI/UX review fixes in four batches, and what server 2.5.0 changes.
- `docs/budget-picker.md`: which budget opens after a fresh sign-in (1.24.0).
- `docs/bank-sync-matching.md`: how bank charges replace pending and typed-in ones (1.21.0); Not cleared yet, Merged from and the wrong-account alert (1.39.0).
- `docs/desktop-mouse.md`: how a computer reaches swipe and long-press actions, and keyboard typing on the keypad (1.23.0).
- `docs/offline.md`: opening and working offline, what syncs after, and the offline browser check (1.33.0).
- `docs/budget-fab.md`: the Budget + button menu and the shared pop-in style in `css/motion.css` (1.26.0).
- `docs/aesthetic-review.md`: the Dec 15 aesthetic review, worked one item at a time with Mickey: items 1–6 done (through 1.41.0, dropdown picker), what's next and how to pick it up ("Pick up here").
- `docs/insights.md`: the Insights tab (days of buffer, age of money, trend charts) (1.47.0).
- `docs/category-icons.md`: drawings chosen for categories and the icon library (1.75.0).
- `docs/search.md`: universal search: two-finger swipe, + menu pill, what it finds and where a tap goes (1.49.0).
- `docs/asks.md`: handing a fix-now item to a household member (Ask someone), permissions and notifications (1.79.0).
- `docs/guided.md`: the Guide tab test (cards, store welcome) and how to remove it (1.77.0).
- `docs/guide-activity.md`: the Guide's grouped Activity list (2.67.0).
- `docs/guide-layouts.md`: Start's layout per look (2.74.0).
- `docs/reveal.md`: the badge reveal after a reconcile (2.75.0).
- `docs/guided-money.md`: Guide Move money and goal Auto-assign.
- `docs/flaw-fixes.md`: fixes from the Dec 28 flaw test (2.52.0 on).
- `docs/flaw-review-2.md`: fixes from the second review, B1 to B33 (2.58.0).
- `docs/flaw-review-3.md`: fixes from the third review, C1 to C17 (2.58.0).
- `docs/flaw-review-4.md`: fixes from the fourth review, D1 to D17 (2.58.2).
- `docs/change-alerts.md`: telling a budget owner what others changed, seen marks, the per-budget switch (2.68.0).
- `docs/coming-year.md`: Coming up (bills due in 14 days) and the whole year (2.59.0).
- `docs/sync-join.md`: how two devices' changes to the same record are joined (2.58.0).
- `worker-bank/README.md`: Worker setup, API, migrations.

Add a dated note for each release to the topic file it belongs to, or start a new topic file and add a line here. Keep every doc under 20 KB (`node tools/check-size.mjs`).

## Tests

```
npm test
```

Last result (Dec 5, after 1.6.7): All 257 tests pass, none skipped. The two tests that needed `ref-testdata.json` (a sample file that only existed on the earlier machine) were removed on Dec 5 at Mickey's request; the round-trip check runs on the built-in sample budget instead. `npm test` also lints the code (`eslint.config.mjs`): no undefined names, no const used before its line runs. Run `npm install` once first.

## Not part of go-live

A separate delight review of ToozBudget is queued for later. Do not start it unless Mickey says go.

## Rules for whoever continues

- Branch: a working branch (`parity-build` is retired). Release by fast-forwarding `main` to the tested commit.
- Parallel run with YNAB (Dec 5 to about Jan 2): a weekly scheduled task runs `node tools/ynab-compare.mjs` (Sundays 6:39 PM Central) and reports differences: Ready to Assign, every category for this month and last, every account balance, transactions in only one app (last 35 days), and the app's money check. It reads the app's budget from D1 with small indexed queries by kind (about 10k rows) and YNAB through the read-only API; `--file backup.json` reads a backup instead. YNAB's API reports past months' Ready to Assign as 0, so only today's is compared.
- Publishing app updates to `main` (after tests pass and a browser check) needs no separate OK: push it right away. Mickey said so again on Dec 5 and doesn't want to be asked "Go ahead" each time. Pull requests, server deploys, migrations and live D1 changes still need his OK on that step.
- No deploy, no migration, no live D1, without Mickey's OK on that step.
- No database export file. A D1 Time Travel restore point before a Worker deploy is fine (Mickey, Dec 11).
- Do not load the YNAB import into production until the new app is live and he says to load it.
- Do not commit YNAB data or tokens. This repo is public.


2026-12-16: v1.48.1 portrait lock: manifest orientation (Android) + CSS cover in landscape on phones (iOS ignores manifest).

- Dec 16 (1.50.0): Undo removes the action's activity entry (op id + `undo` flag, server deletes by op_id); Redo re-records it. Bank syncs have no person (user_id null, shown as "Bank sync"). Activity opens from Settings › Data.
- Settings tabs (You, Budgets, Banks, Device): docs/settings.md.
