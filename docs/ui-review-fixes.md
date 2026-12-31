# UI/UX review fixes (Dec 14, 2026)

The Dec 11 review found 42 issues; Mickey picked a fix for each (Dec 12). They were built in four batches on `claude/project-thread-mda1m4`, not yet released. Each batch passed `npm test`, lint, the size check and the GitHub checks.

## Batch 1: look and wording
Issues 1, 5, 7, 10, 18, 19, 22–27, 31, 39–42. Amount entry stays cents-first (typing 80 is $0.80): Mickey's rule.

## Batch 2: budget and money moves
Issues 2–4, 6, 8, 9, 11–14, 16, 17, 20, 21. Money moves: `js/movelog.js` (rows of one move), `undoMove` and `canUndoMove` in `js/mutate/assign.js`; History lists this month's moves with an Undo on each. Tapping a category's name opens `js/views/budget/catsheet.js`. Activity: a move from several sources is one line that expands; the server combines the pieces of one push (`combineMoves` in `worker-bank/src/activity.js`), which needs the 2.5.0 deploy.

## Batch 3: transactions and payees
Issues 30, 32–34 (15: no change). The filter sheet is `js/views/transactions/filtersheet.js`. Payees moved into Settings. Editing a transaction's payee asks whether to change the other transactions with that payee (`renamePayee` in `js/mutate/categories.js`: a payee record's display name, so bank names stay as they came and imports still match).

## Batch 4: sign-in and household (server 2.5.0)
Issues 28, 29, 35–38. Google is the only sign-in: password sign-in, joining with a password, new sign-in links and device accounts are gone (no member had a password when this was built). Budgets from an old device account still open from the first screen's More options, without a password. People: tap a person for Activity, Role and budgets, Remove. One role line per person (Account owner, or Budget owner / Spender per budget); invites are "Make invite link", 7 days for both kinds, with "What they can open". A budget made with setup shows a First steps card (`js/firststeps.js`) until its three steps are done or it's hidden.

Server 2.5.0 needs a deploy (with a restore point) before the batch 4 app ships: the app no longer offers passwords, and People reads `budgetRoles` from `/household/members`.

## Released (Dec 14, 2026)
Server 2.5.0 deployed with a D1 restore point (bookmark in the Deploy server run's notices), then app 1.17.0 shipped all four batches.

## Fix transactions rework (Dec 14, 2026, app 1.18.0)
Mick's feedback after 1.17.0. The attention notice is one slim button that opens Fix transactions (the separate Fix button is gone). The sheet uses the searchable picker with each category's Available (`searchableSel` with `noteOnTrigger`), a ✓ per suggestion and Confirm all (2+). Picking the suggested category confirms it: a native select fired no change for it, so suggestions couldn't be confirmed before. Focus rings are inset app-wide (`:focus-visible` offset -2px) because scrolling sheets and rounded cards clipped them. The `filter` chip got a background. Smoke steps 26-28 cover the sheet.

## Payees redesign (Dec 14, 2026, app 1.19.0)
Mick picked option A, the tidy list. Code in `js/views/payees/` (`list.js` the rows and filter chips, `payeesheet.js` one payee's sheet, `status.js` the pure parts with `tests/payee-list.test.mjs`). Each row is a button: name, "Default · Gifts" / "Suggested · Gifts" / "No category", count. The sheet holds None / Default / Suggested, the searchable picker with Available, See transactions and Rename. Merging uses Select mode (checkboxes only then). `setPayeeMode` clears the other kind, because `payeeCategoryState` reads Default first, so Default to Suggested didn't stick before. A mode tapped with no category waits until one is picked (no silent first-category fallback). Smoke steps 29-29e.
Dec 14, 1.19.1: the picker's heading (`searchableSel` `heading`) repeats the payee, amount and date, since the full-screen picker covers the sheet (Mick's ask).
Dec 14, 1.19.2: the picker heading is a shaded box (caption, payee and amount larger, date) so it stands apart from the list (Mick's ask).

## Selection toolbar (Dec 14, 2026, app 1.20.0)
Mick's ask: the select-mode bar was sticky at the top and covered the row he pressed (the list keeps the pressed row in place, so it ended up under the tall bar), and it looked cluttered. He picked the bottom toolbar of three options. `js/views/transactions/selbar.js`: while rows are selected, a fixed toolbar covers the tab bar (count, Select all, Done; then Edit for one, Confirm for suggestions, Category, Account, Clear/Unclear, Delete with icons). On desktop (960px+) it is sticky at the bottom of the list. `selectionTools` is unit tested (`tests/selbar.test.mjs`); smoke steps 30-32 check no row is hidden behind it and it fits 390px.

## Apostrophe capitals (Dec 14, 2026, app 1.20.1)
`toTitleCase` started a word after every apostrophe, so bank and typed names came out "Newk'S". `fixApostropheCaps` (util.js) lowers 's/'t/'d/'m/'ll/'re/'ve after a lowercase letter or a lone I; all-caps names and O'Brien keep their capitals. Stored names were not rewritten: `displayName` and the payee lookups by shown name (`shownName` in payees.js) apply the same fix, so old "Trader Joe'S" records show right and keep their categories. Live data on Dec 14 had 3 payee records, about 16 transactions and 6 bank names stored with the capital. Test: `tests/apostrophe-names.test.mjs`.

## Editing while reconciling (Dec 14, 2026, app 1.22.0)
Mick's ask: add, edit and delete transactions from the reconcile sheet without it closing. He picked "swipe like Transactions" of three options. `js/views/accounts/reconcile.js`: rows swipe right to Edit (the usual editor, stacked on top) and left to Delete (confirm, then an Undo toast that calls `ctx.undo`). "+ Add transaction" opens a new one on this account with the leftover gap as the amount (`gapAmount`: a charge or a refund). After each change `refresh` re-reads the balance and rows; ticks are kept and new rows start ticked (`nextTicks`); until the person types the bank balance it follows the app's balance. `openTx` takes `onClose`; the refresh waits a tick because the editor closes before the new budget is in place. Finish and Adjust refuse while a line on the account needs a confirmed category. Tests: `tests/reconcile-edit.test.mjs`; smoke steps 33-33e (delete, Undo, edit, add, fits 390px).
Dec 14, 1.22.1: the tab bar (z-index 30) sat over the toolbar's buttons, leaving only the count line visible; the toolbar is now z-index 35, slides in only when selecting starts, and smoke steps 30-31 check every tool is on top.
Dec 14, 1.24.2: Mick found the toolbar too easy to mistake for the tab bar. It's now an accent-colored panel (the header's color) with rounded top corners and a shadow, tinted tiles per action, Delete as a red tile, Done as a pill.

Dec 14, 1.24.6: picked transactions get an accent tint and outline on every row (the even-row stripe in css/7-later.css used to win over the selected color), and the check mark is accent too. Smoke step 31 checks both picked rows look alike and unlike unpicked ones.

1.25.0 (Dec 14): tapping a category's name opens its sheet with a history chart on top (Assigned and Spent bars, Available line; `js/views/budget/cathistory.js`), then the month's figures, goal and notes, then one card per month. A group's long-press, right-click or ⋯ menu has Group history (archived categories in the group count, so past months add up). All histories share `historyPanel` in `history.js` and the range/Month-Year choice saved on the device. Mickey asked for no Left unassigned line on the Budget history chart; the month cards still list it.

## Settings › Budgets tidy (1.30.0, Dec 14)
- This budget keeps only Rename; Accounts and cards left (the Accounts tab has it). The Payees card is last on the page.
- Payees card: Open (Payees screen), then "Remove or reset" as counts. A count opens its list (`js/views/payees/settings.js`, logic in `resets.js`): Reset all at the top asks first, each item's Reset acts at once with an Undo toast. The words list has + Add; the inline word chips are gone.

## Pull down to sync (1.31.0, Dec 14)
- Mickey picked pull down plus a computer icon. `js/pullsync.js`: pulling down from the top of any page (touch, signed in, nothing open, not on a touch-action: none element) or the header's ↻ (shown only for hover + fine pointer) runs household sync, then asks the bank now (`requestSync`) and brings transactions in (`pullBank`), then toasts the result. Both Sync now buttons (Household, Bank sync) are gone; their hints say how to sync.
- 2.3.0 (Dec 23, Mickey picked "Gold thread"): the spinning chip and result toast are replaced by `js/syncthread.js`, a line under `.topbar` or the Guide's `.gd-top` with a result pill; the "what changed" bubble still shows. Options page: project files `pull-sync/choices.html`.
- 2.6.2: the thread is a child of the header (not a measured fixed element, which lagged the iOS bounce); the Guide sets `overscroll-behavior-y: none`.
- Not yet tried on a real iPhone: the smoke check runs signed out, so it doesn't exercise the pull.

## Dec 15: First steps after setup (1.34.1)
The First steps card never showed: `finishWizard` set `firstSteps: true`, but the store's budget header (`js/store.js` `explode`) and `normalizeBudget` both list their fields and dropped it on save. Both now keep it only while it is `true`, so hiding the card (false) or an older budget (unset) writes nothing new. Tests in `tests/firststeps.test.mjs`. Found in the Dec 15 aesthetic review; the rest of that review is being worked through item by item with Mickey.

2026-12-18 (1.56.1, Worker 2.6.1): Member and View only budget roles removed (Mick). Budget roles are Budget owner and Spender; old stored member rows read as owner and viewer rows as no access (`normalizeBudgetRole`), so no migration.

## Payees sheet (2026-12-21, 1.58.3)
Payees and their default categories is a sheet over Settings (openPayeesSheet in js/views/payees/list.js); nav "payees" redirects there. Press and hold a row selects it and starts multi-select for combining. A payee default/suggested category can be Ready to Assign (RTA); a new transaction from it is income (isRefund). Pickers there show no amounts.

- 2026-12-21 (1.65.0): the category sheet (catsheet.js) shows Available, assigned/activity, goal and notes on top, then Activity / History / Settings tabs. Settings is `categoryForm` from category.js, also used by the standalone settings sheet.
- 2026-12-21 (1.66.0): tapping an account row or its balance opens its page (js/views/accounts/page.js): balance, Reconcile and Transfer, then the latest 50 transactions with a link to all of them.
- 2026-12-21 (1.67.0): cuts. Demo budget removed (its data is now tests/fixtures/sample-budget.js); unused update banner removed; CSV Import moved to Settings › Budgets; payee reset lists under Advanced; Insights is a tab in the sheet behind the Budget month title; themes are one "Theme colors" button, with "Match this phone" and the night theme removed (js/thememigrate.js keeps the colors that were showing).
- 2026-12-23 (2.2.2): Mick asked for the category sheet's History tab to list months in a plain Month / Assigned / Spent table (`spec.table` in `history.js`) with no tap to jump; chart and range tabs stay. Group and Budget history keep their cards.
- 2.73.0 (Dec 31): both accounts screens mark each account reconciled today, past week, or over a week or never (`recMark` in `js/views/accounts/extra.js`); replaces the "Reconciled N days ago" text.
- 2.73.1 (Dec 31): reconcile marks are placed and styled per Guide look (end of `css/guide-looks.css`), with the key under the card title.
