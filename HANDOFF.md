# Handoff: ToozBudgeting go-live

**Dec 5 (Mickey): `parity-build` is retired.** Work on a feature branch and release by fast-forwarding `main` (GitHub Pages serves it). Ignore the `parity-build` steps below; they are kept for history.

Written Friday, Dec 4, 2026, 11:49 AM CT, for picking this up in Claude.

## Where the code is

- Repo: `https://github.com/michaelmatusikjr/ToozBudgeting` (public).
- The go-live branch is `parity-build`. Claude's Dec 4 work is on `claude/serene-pasteur-17zpww`, which is `parity-build` plus the fixes below. Moving `parity-build` up to it needs Mickey's OK.
- This branch includes the YNAB-style credit-card change, commit `19e1f5b`.
- `main` is the live GitHub Pages site. App releases go to `main` as soon as tests pass (see the rules at the end); pull requests still need Mickey's OK.

## What Mickey wants next

He wants to go live, and he wants to start over with fresh data from YNAB. He declined backing up the live database, because he is fine losing what is in it and replacing it with the YNAB import.

The next step is a review, not a production change: open this branch locally and load the YNAB import file with Settings → Import Backup, so Mickey can look at it. Loading a backup replaces everything in that copy of the app. Do that only in a local copy. Do not load it into the live app.

After he has reviewed it, the production steps below each need his OK at that moment.

## Go-live order (finished)

**All done (marked finished Dec 10 with Mickey's OK).** The Worker is live past 2.2.0 (2.3.1 on Dec 10), the app on `main` is past the parity merge, and the YNAB data is loaded. Kept below for the record only; nothing here is waiting. Live deploys, migrations and D1 changes still need Mickey's OK each time.

1. **Review the import locally.** This is the next step. Not a production step.
2. **Skip the live-database backup.** Mickey said "Not yet, don't back up the database," and then said he wants to start fresh from YNAB.
3. **Read-only check for old category-level access.** The roles migration `worker-bank/migrations/0005_budget_roles_activity.sql` stops and changes nothing if any membership or pending invite has a `categories` key in `scopes`. If any exist, stop and ask Mickey per person.
4. **Run the roles and activity migration, right before the deploy.** `npx wrangler d1 execute toozbudgeting-bank --remote --file=migrations/0005_budget_roles_activity.sql`. The plan once called this `0004`, but `0004_link_sessions.sql` already shipped. The 2.2.0 Worker reads the tables this creates, so migrate first and deploy straight after: deploying first takes sign-in and sync down until the migration runs. The file stops with nothing changed if step 3 finds category scopes. Run it once; a second run stops at "duplicate column name".
5. **Deploy the Worker** (`toozbudgeting-bank` in `worker-bank/`, version 2.2.0). Do not deploy until he says so. Then check `/health` says `"ok": true` and `"version": "2.2.0"`.
6. **Check each person's access** against the roles mapping. Also sign in once on a real iPhone from the installed app: redirect sign-in now needs a short-lived cookie (`tz_signin`) to match, which closes a login-forgery hole, and only a real iPhone can confirm Safari keeps it across Google's page.
6b. **Drop the old Daily Tracker link tables:** `worker-bank/migrations/0006_drop_app_links.sql`, after the 2.2.0 Worker is live. This deletes the sealed Daily Tracker sign-in keys stored there. Needs Mickey's OK like the other live steps.
7. **Merge `parity-build` into `main`**, with a What's New entry and a version bump. GitHub Pages publishes `main`. Shipped as app version `1.6.7` (`js/util.js`), cache-bust `?v=167`, service worker cache `tooz-shell-v26`. 1.6.7: money check (`moneyGap`/`moneyCheck` in `js/calc.js`, 🧮 alert in `js/notify.js`): bank cash + card credit = category balances + Ready to Assign + this month's credit overspending − uncategorized spending − `inflowAdjust`. Holds to the cent on all 83 months of the five imported budgets; when it doesn't, the alert names the first month that is off. Only the current month is checked on a render; the walk back runs only when it is off. 1.6.6: Ready to Assign lines on a card, in either direction, only change the debt (YNAB: Shein charges and refunds, PERKS, Kaylynn's $40.60/$39.00); only the part that moves a credit balance on the card counts (YNAB: the Target RedCard $64.11 adjustment against a $64.11 credit). 1.6.5 handled only money in, so Shein charges sent to Ready to Assign showed -$25.34. 1.6.5: cash back on a card (income, Ready to Assign) works like YNAB: it lowers the debt, Ready to Assign and the payment category don't change (only cash back beyond the debt comes back, like an overpayment). Checked against YNAB's own USAA PERKS CASH BACK line (Jan 2024). 1.6.4: a record the server refused waits an hour before it is sent again (unless it changes), after resending ~8,400 refused records every sync used up D1's free 5 million daily reads on Dec 5. 1.6.3: payee merge suggestions are stricter (filler, bank noise and common words ignored; payments, transfers and payroll kept apart from stores; every group member matches every other). 1.6.1 fixed Settings (Import Backup, Create, Rename, Delete budget, Factory Reset) and search suggestions. 1.6.2: opening balances never need a category; reconciled lines can change category (not into a card payment); the Fix sheet offers Ready to Assign and says why when it refuses. Every device should update before the import is loaded: older app versions still keep income as a monthly total.

   **Done (Dec 4, Claude):** `main`'s later Worker work (pull requests #4, #5 and #7, through `5739e06`) is merged into this branch, so `main` can merge cleanly (with Mickey's OK).

   **Then removed (Dec 4, Mickey's decision): the shared sign-in with Daily Tracker.** Each app keeps its own Google sign-in. Daily Tracker already has its own (its 1.23.1, on its own Worker `daily-tracker-push`, its own Google client) and stopped using this Worker in its 1.23.0, so nothing live calls `/apps/...`. `src/apps.js`, the `/apps/...` routes, the `?app=` redirect sign-in, and the `app_links` / `app_prefs` tables are gone from this branch. The combined Worker is `2.2.0`.

8. **Load the YNAB import in the live app** with Settings → Import Backup. Only after the new app code is live. The live app before this merge still uses the old credit-card math, so the payment categories would look wrong. Import Backup replaces everything currently in the app.
9. **Watch for a day:** denied pushes and the bank inbox.

Do not run `wrangler`, deploy, migrate, or touch the live D1 database before the matching step is approved.

## The import file is not in this repo

The repo is public. Do not commit the YNAB export, the converted backup, or a YNAB token.

The one-time converter and its output are not in this GitHub repo. They were built on a separate computer, at these paths, which a clone of this repo will not have:

- Converter: `/workspace/tb-parity/ynab-import/convert.mjs`
- Combined backup: `/workspace/tb-parity/ynab-import/out/toozbudgeting-from-ynab.json`
- Review notes: `/workspace/tb-parity/ynab-import/out/review-all.md`

The backup contains 5 plans, with Matusik Budget as the active one:

- Matusik Budget
- Kelli's Plan
- Kay's Budget (archived)
- Kaylynn's Budget 2025 (archived)
- Kaylynn2026

It is a ToozBudgeting backup JSON (`app: "ToozBudgeting"`, `schemaVersion: 1`). Mickey reviews it, then loads it with Settings → Import Backup. It is not a built-in YNAB connection.

Ask Mickey for that file if you do not have it. Do not regenerate it by putting a token in the repo. The token, if needed, is the environment variable `YNAB_API_TOKEN`. Never print it.

## Credit-card decision (done)

Mickey approved changing ToozBudgeting to YNAB-style credit cards. He is not holding the old JSX behavior for this.

Approved behavior, implemented in `19e1f5b`:

- Funded card spending moves into that card's payment category. The move is calculated. It is not written into Assigned, so a card purchase does not lower Ready to Assign.
- The payment category means cash set aside to pay the card. Compare it with what the card owes. It can differ from the card balance.
- One payment entry records both the checking side and the card side, unless the other side already exists.
- An opening card balance does not reduce Ready to Assign and does not zero the payment category.

Do not put the funded move back into Assigned. Assigned comes out of Ready to Assign.

Checks for new entries, covered by `tests/card-funding.test.mjs`:

1. Checking 1,000, assign 100 to groceries, 100 grocery purchase on the card: Ready to Assign 900, groceries 0, payment category available 100.
2. Then one payment of 100: checking 900, card 0, Ready to Assign 900, payment category available 0.
3. Groceries had only 40, card purchase 100: groceries -60, payment category available 40, Ready to Assign unchanged.
4. Opening checking 10,000 and card balance 500: Ready to Assign 10,000, payment category available 0.

Calculation choices (accepted):

- On the same day, purchases and refunds are ordered before payments, so an imported ledger stored newest-first does not treat a same-day purchase as card credit.
- For the funded-move calculation only, a negative spending-category balance from an earlier month is treated as 0.

Added Dec 4 (Claude, approved by Mickey), checked against YNAB's own numbers:

- **Overpaying a card:** the part of a payment beyond what the card owes leaves the card in credit. The payment category is charged the whole payment, and that extra part goes back to Ready to Assign, as in YNAB (`cardOverpaid` in `js/calc.js`). A card in credit shows "$X credit" on Accounts.
- **Card overspending resets:** a category overspent on a card starts the next month at 0, and that part stays as card debt (`creditOverspent`). Cash overspending still carries forward as before.

## What already matches, and what does not

Checked Dec 4 against the YNAB API (read-only). The import matches YNAB exactly: every transaction, split line, category, monthly assignment and month's income, for Matusik Budget and Kaylynn2026. The only things missing are 4 transactions entered in YNAB on Dec 3, after the export (H-E-B 23.14, Amazon 21.63, Walmart refunds 21.04 and 64.89). Add them by hand after loading.

With the two card rules above, the app now matches YNAB:

- Matusik Budget Ready to Assign 0.00 (YNAB 0.00; December alone 1,607.58, with 1,607.58 assigned to January Mortgage). The old 836.01 gap was eight card overpayments.
- Kaylynn2026 Ready to Assign 6,043.67 (YNAB 6,043.67).
- Money in budget accounts plus card credit equals categories plus Ready to Assign at every month end, except a month that ends with card overspending (as in YNAB).

Still open, and left alone on purpose:

- **Activity list.** Clicking Activity on a payment category opens transactions categorized to that payment category. The funded move is included in the activity number, but it is not a transaction, so the list does not show it.
- **Archived Kaylynn's Budget 2025.** Card payments were imported as uncategorized negative expenses. Import-mapping issue; leave it unless Mickey asks.

## Adversarial review (Dec 4)

An Opus reviewer tried to break the app. Claude checked each finding with a probe and fixed all of them. Each fix has a test.

- **Worker:** the 0005 migration guard really stops now (it could never pass before), and the go-live order above avoids an outage. A push can't move a record into another budget or change its kind. Bank ack only touches batches this session claimed, held batches can't gain transactions, and the inbox skips batches a person can't write. Household owners see every budget (their devices no longer drop budgets). `/health` shows details only to owners. Redirect sign-in is bound to the browser that started it. Refused and unreadable records are named in the push answer.
- **Money:** income is worked out from transactions, so two devices adding income in the same month no longer overwrite each other. Older budgets move over once with every month unchanged (checked month by month on the YNAB import: Ready to Assign and category totals identical in all 5 budgets). Imported YNAB "Ready to Assign" outflows (2 in Matusik, 3 in Kaylynn2026) become lines categorized to Ready to Assign; the two archived budgets keep a fixed monthly amount for differences no line explains. Also fixed: income on a card raised the debt; sending an outflow to Ready to Assign flipped it to income; a negative opening balance became positive; deleting a card stranded its payment-category money; deleting one side of a card payment left the other; editing a transfer or payment whose other side is reconciled duplicated or double-counted; split lines went stale when a pending charge posted at a new amount; card payments could be split lines; cards' opening rows blocked archive and delete.
- **Data safety:** CSV import rejects impossible dates and reads more amount formats, and says how many rows it left out. A backup whose items share ids is refused instead of losing data. Records the server refuses stay pending and are counted in Household. The restore sheet no longer promises an Undo. The full-state localStorage copy is only kept without IndexedDB, and the unread change log is gone. Test tools load only with `?devtools=1` or locally. The service worker precaches every module. Payees grouping is about 10× faster.
- **Second review (Dec 5):** a second Opus reviewer attacked the fixes and found 11 problems, all confirmed and fixed with tests. The ledger-income marker now lives in its own record, so an older app version can't erase it, and older versions' monthly totals are no longer deleted. A bank dropping one side of a card payment, or an edit to one side, no longer deletes the other side. Closing and deleting an account now takes its money out of Ready to Assign. Income on a card frees the payment money it no longer needs. Transfers and matched payments can't be recategorized on one side. A card can't be deleted while a bank payment points at it. Bank transaction ids are now scoped to their budget, so the same bank in two budgets can't clash, and a device never takes another budget's copy of a refused record. CSV files are read day-first throughout when any date needs it, and decimal commas work. Restore drops exact duplicate items instead of refusing. After all this, every category in every month matches YNAB (98/98 Kaylynn2026; 3,911/3,915 Matusik, where the 4 are December, explained by the 4 transactions added after the export), and so does every month's Ready to Assign.
- **Known and left as YNAB does it:** a card purchase sent to Ready to Assign takes money from Ready to Assign without setting it aside for the card (YNAB's payment categories match this). Cash back on a card now follows YNAB (checked against the USAA PERKS line, Jan 2024). If a phone's first download of the household is cut off partway and the app is reopened before it finishes, the one-time income move could run on incomplete data; it only matters for budgets saved by older versions, and the go-live import doesn't depend on it.
- **Cleanup:** dead code removed, the overspending walk reuses the rollover rule, the app's and Worker's sync kinds are checked to match, category-scope leftovers removed, activity CSV keeps negative amounts as numbers, READMEs updated.

## Dec 5 evening: Matusik Budget didn't fully upload (fixed)

The first YNAB import (Nov 28) stored Matusik Budget as `ynab-6c8624cc…`; the go-live import uses the real id `6c8624cc…` with the same item ids. The server refuses moving a record between budgets, so about 8,400 items were refused. With Mickey's OK: deleted the 12,139 leftover rows of the already-deleted `ynab-6c8624cc…` copy (its header tombstone kept; D1 time-travel bookmark before the delete: `0000005b-00000000-00005138-c6a4cce0675787bd2233f112cad6f7b8`), and Worker 2.2.1 lets a record move out of a budget that is deleted or has no header (moving out of a live budget is still refused; writing into the new budget is checked as usual).

## Dec 5: D1 free-tier read limit hit

The phone resent ~8,400 refused records every sync for about two hours (about 4.8M rows read), plus about 1M from Claude's own checks, so D1's free 5M daily reads ran out and the database was unavailable until midnight UTC. App 1.6.4 holds refused records back for an hour unless they change. Worker 2.2.2 (deployed Dec 5, with Mickey's OK) makes `/me` check existence instead of counting every record. Migration `0007_records_kind_index.sql` reported success while reads were blocked; confirm the `records_kind` index exists after the reset. Keep ad-hoc queries on `records` small and indexed (by `household_id`, `seq`, `id` or `kind`): a scan of the table reads every row.

## Dec 5: transaction notifications (app 1.11.0, Worker 2.3.0)

Closed-app Web Push from the bank Worker: one notification per new posted bank transaction dated in the last 4 days (payee, amount, account), at most 5 one by one per sync and then a summary; the app icon's badge counts them (sw.js keeps the count in IndexedDB `toozbudgeting-push` › kv › `badge`; the app clears it when opened or made visible). A first sync of a new bank (no cursor yet) sends nothing. Recipients follow the roles: household Owners get every account; others only accounts linked to a budget they have access to; signed-out people (no live session) and removed members get nothing. Code: `worker-bank/src/notify.js` (+ `webpush.js`, `b64.js` copied from Daily-tracker), routes `GET /push/key`, `POST /push/status|subscribe|unsubscribe|test`, table `push_subs` (migration `0008_push_subs.sql`). App: `js/push.js` (the old reminder push server's register key was removed; it stays in git history), Settings › Notifications › New bank transactions. `VAPID_PRIVATE_KEY` was set as a Worker secret on Dec 5 (with Mickey's OK, part of this feature); the public key is in `wrangler.toml`. The app shipped Dec 5 (1.11.0, 1.11.1). Migration 0008 was applied and Worker 2.3.0 deployed on Dec 6, about 9 PM Central (the scheduled 6 AM run arrived late); the `records_kind` index from 0007 was confirmed.

Also in 1.11.0: Transactions swipes. Left: Delete (inner), Clear/Unclear (outer, a full swipe runs it). Right: Edit (inner), Details (outer). Details (`js/views/txDetails.js`, pure parts in `js/txInfo.js`) shows the fields, the payee (shown name, and since 1.11.1 the transaction's original payee name from before a merge, plus the bank's name if different; the other names merged into the payee are not listed, Mickey's choice) and, for household Owners and the budget's Owner, the transaction's activity (`GET /budgets/:id/activity?target=<txId>`, plus the transfer partner's). Worker 2.3.0 records the other transactions an event changed (a bank sync, a multi-select edit) in `activity_targets`, so each transaction's history finds them; migration 0008 also adds the `activity_target` index so these lookups don't scan the budget's activity. Events from before 2.3.0 that changed several transactions show only under the first one.

## Tests

```
npm test
```

Last result (Dec 5, after 1.6.7): All 257 tests pass, none skipped. The two tests that needed `ref-testdata.json` (a sample file that only existed on the earlier machine) were removed on Dec 5 at Mickey's request; the round-trip check runs on the built-in sample budget instead. `npm test` also lints the code (`eslint.config.mjs`): no undefined names, no const used before its line runs. Run `npm install` once first.

## Not part of go-live

A separate delight review of ToozBudgeting is queued for later. Do not start it unless Mickey says go.

## Rules for whoever continues

- Branch: a working branch (`parity-build` is retired). Release by fast-forwarding `main` to the tested commit.
- Parallel run with YNAB (Dec 5 to about Jan 2): a weekly scheduled task runs `node tools/ynab-compare.mjs` (Sundays 6:39 PM Central) and reports differences: Ready to Assign, every category for this month and last, every account balance, transactions in only one app (last 35 days), and the app's money check. It reads the app's budget from D1 with small indexed queries by kind (about 10k rows) and YNAB through the read-only API; `--file backup.json` reads a backup instead. YNAB's API reports past months' Ready to Assign as 0, so only today's is compared.
- Publishing app updates to `main` (after tests pass and a browser check) needs no separate OK: push it right away. Mickey said so again on Dec 5 and doesn't want to be asked "Go ahead" each time. Pull requests, server deploys, migrations and live D1 changes still need his OK on that step.
- No deploy, no migration, no live D1, without Mickey's OK on that step.
- No database backup. He declined it.
- Do not load the YNAB import into production until the new app is live and he says to load it.
- Do not commit YNAB data or tokens. This repo is public.

## Dec 5: 1.7.0 Transactions screen rework (branch `claude/bold-lamport-28isjk`)

Mickey's 13-point list for the Transactions screen. Rows: date, payee, amount on top; account and category underneath; no buttons inside a row. Tap opens a split or note (📝/🔀 marks show which rows have one). Swipe right: Clear/Unclear (inner), Edit (outer; a full swipe edits); swipe left: Delete (with the same confirm as before). Uncleared rows are dimmed; reconciled amounts get a ledger double underline (Mickey picked it over a watermark lock, an edge stripe and an inline lock). Long-press selection keeps the pressed row in place. Filters: Cleared/Uncleared; date pickers no longer close on iPhone; the amount filter uses the app's pad. Edit card: one scroller, no sideways scroll, no bottom Discard, a Transfer switch (on: Transfer to; off: Payee and Category), one tap flips − / +. Every amount entry is cash-register style (`amountEntryValue` in `js/util.js`: 100 is $1.00; a number after × or ÷ is a plain count). Dropdowns fit above the keyboard and lock the page behind them. Swipe code: `js/swipe.js` (ported from Daily Tracker's `js/rowSwipe.js`).

1.7.1 (Dec 5): search keeps the iPhone number keyboard (typing repaints only suggestions and the list), a decimal searches an exact amount, card payment categories are not offered in search, the lifted swipe card is 10px wider than the row on each side.

1.8.0 (Dec 5): arriving on Transactions from another page shows reconciled rows with the filter panel closed (`ctx.go` in `js/app.js`, `applyTxNav`); the ⚙️ stays lit while a hidden panel filter is set. Budget History: range tabs 6M/1Y/2Y/All and Month/Year grouping (`historyView` in `js/views/budget.js`, remembered on the device); Jump to Today opens this month. Undo/Redo buttons left the phone tab bar: swipe it left to undo, right to redo (`bindUndoSwipe`); the desktop sidebar keeps its buttons.
Reorder (1.8.0): the old drag re-rendered the budget on the first move, which removed the touched row and ended the iPhone touch stream. Now `startReorderDrag` in `js/views/budget.js` never re-renders mid-drag: the row/group floats (position: fixed, pointer capture on the ≡ handle), a placeholder moves through the DOM, the page auto-scrolls near the edges, and `placeCategory`/`placeGroup` runs once on release. Entry: ↕ in the column header or Reorder in a row's long-press menu; a floating Done ends it.
1.9.0 (Dec 5): themes are contrast-checked. `fixContrast` in `js/theme.js` checks each text color against the surfaces it sits on (`TEXT_PAIRS`, 4.5:1, ink 7:1) and picks `--on-good/--on-danger/--on-purple/--on-amber/--on-gold/--accent-ink` (white or near-black) for filled backgrounds; CSS no longer hard-codes white text on colored fills. The built-in CSS values already pass (`tests/theme.test.mjs`); `paintTheme` also runs the check at runtime, and custom colors go through it, so clashing picks still read. Theme settings on the device: `theme` (named, `custom` or `system`), `themeLight`/`themeDark` (Match this phone), `themeNight` `{on,start,end,theme}`; `startThemeClock` in `js/theme.js` repaints every 30 s, on return to the app, and on a light/dark switch. Time zone is always the device's (`Intl`); the picker and location lookup are gone and an old stored override is cleared at start. Settings no longer offers "Download this device’s old budget" (the backup stays in device storage) or the Share Budget card (it opened the same People sheet as Household › People). The tab-bar undo swipe shows a button growing from the edge (`bindUndoSwipe`, armed at 96 px; release armed to run, drag back to cancel).
1.9.1 (Dec 5): `--navy` is a header background in some themes and a text color in others, so text now uses `--navy-ink` (checked against cards and page) and header secondary text uses `--on-navy-soft`; the header no longer uses fixed white transparency. The toolbar no longer slides during the undo swipe. Settings repaints off-screen and keeps the tapped section where it was (`paint` in `js/app.js`), so changing a setting doesn't jump the page. What's new has real demos for 1.7–1.9 (`swipeRow`, `cents`, `undoPull`, `reorder`, `history`, `themes`) and a taller stage.
1.9.2 (Dec 5): What's new animates only the newest release that has slides (`latestVersion` in `js/whatsnew.js`); older releases show as one text list ("Earlier updates"). Only the current release's demos stay in `demos`; add new ones per release and drop the old ones. *(Superseded by 1.13.2: What's new is text only.)*
1.10.0 (Dec 5): the budget page's tile row is gone. Actions open from a swipe menu (`js/actionMenu.js`, geometry in `js/arc.js`): a sideways swipe across the budget opens an arc of actions on the chosen side (`actionSide` on the device, Settings › Appearance) over a blurred page; hold and slide to highlight, release to run; the arc's center is neutral, so letting go right away leaves it open for a tap. A small handle on the screen edge opens it too (desktop/accessibility). The goals banner is a slim themed strip that opens Goals. The totals bar docks on the tab bar's measured height (`--tabs-h`, set by `trackTabsHeight` in `js/app.js`).
1.10.1 (Dec 5): the action menu is a wheel. A sideways swipe anywhere on the Budget page (one document listener, `bindBudgetActionsOnce` in `js/views/budget.js`; not on the tab bar or over a sheet) opens it mid-screen on the chosen side, default left (swipe right; Settings › Appearance can switch it). It opens on an empty middle slot; thumb travel turns the wheel (`js/arc.js`: one item per 44 px, thumb up brings the item below), release runs the middle item; release on the empty slot leaves it open for taps. No edge handle. Blur is 1.5 px.
1.10.2 (Dec 5): totals bar z-index 25 (above note icons, below the tab bar and the menu). Menu: while open, vertical drags (and the mouse wheel) turn it and the page never scrolls; swiping back toward its edge (60 px, `DISMISS_AT`) puts it away, during the first hold too. Undo/Redo name the change: each undo step stores `{ state, label }` (the op label, else `describeStateChange` in `js/changeLabel.js`), shown in the swipe pill and toast. Add Category enables as the name is typed. Active budget first in Settings › Budgets. Activity: `openActivity(ctx, { budget })` or `{ person }` (People: tap a person); person mode asks every budget the viewer may read (`activityBudgets`: household Owner all, budget Owner theirs; the Worker enforces the same) and merges newest first. Transactions alternate row shading.

## Dec 10: 1.12.0 (branch `claude/affectionate-ritchie-f47oyw`) and Worker 2.3.1 (not deployed)

Mickey's 13-point list. Done in 1.12.0:
- **Amount pad:** the pad closes on pointerdown, so the click that followed landed on the sheet's scrim (closing it unsaved) or its Save. `swallowNextClick` in `js/ui.js` eats that one click when Done, the backdrop or ✕ closes the pad. The empty `$0.00` uses the typed-amount style, faded.
- **Settings decluttered:** `infoBtn`/`secHead` in `js/ui.js` put explanations behind an ⓘ. Data: Backup & Restore is two buttons under one header (the clipboard copy/paste box is gone); Factory Reset is a button with an ⓘ. Account: guest Household and Bank sync text hidden; "This device" rows (swipe menu side, time zone); notifications reduced to the control.
- **Payees:** reset suggestions, exclusion words, unmerge all and remove all payee categories moved to Settings › Budgets › Payees (`payeeSettingsCard` in `js/views/payees.js`); the Payees page has an Options link there. Merge floats above the tab bar with Clear (`.pay-float`).
- **Budget:** Edit All Goals and the Goals menu item are gone (goals are set per category). The goals banner opens **Fund goals** (`openFundGoals` in `js/views/budget.js`; `planGoalFunding`/`fundGoals` in `js/mutate.js`): pick short goals and sources (Ready to Assign and any category with money); one undo step and one History entry. Auto-Assign is different (Ready to Assign only, every goal) and stays. ✕ hides the banner for that budget and month (device setting `goalBannerHidden`). The menu's center is a Close pill the size of the actions.
- **UI audit:** switches use the theme accent and flip on tap (`:checked`), native checkboxes use `accent-color`; iOS date/time/month inputs no longer overflow (they ignore width:100% on iPhone); fields and sheets can't grow past the screen; Accounts section headers shortened.
- **Test tools removed** (`js/dev/testtools.js`, the Test Budget, the 🧪 cards, `?devtools`); `tests/fixtures/sampleBudget.mjs` keeps the sample budget for tests.
- **What's new:** ~~every page has an illustration (`js/wnArt.js`)~~ removed in 1.13.2 (text only).

**Google sign-in (JWKS_UNREACHABLE):** not Google. Logs show D1's free daily row-write limit (100k) was used up on Dec 6 UTC (160k rows written: the Matusik re-upload after the Dec 5 cleanup), so the Worker's cache write of Google's keys failed and was reported as "Couldn't reach Google". Usage is back to normal (5k–40k/day) and no sign-in has failed since. Worker 2.3.1 (committed, **not deployed**: needs Mickey's OK) caches the keys best effort and reports a used-up quota as `SERVER_LIMIT` with when it resets.

**Done in 1.13.0:** Mickey picked direction B (Soft duotone); see below. The What's new pictures were dropped in 1.13.2 (text only), right after 1.13.1 redrew them.

## Dec 10 (later): 1.13.0
- Worker 2.3.1 is deployed (health shows 2.3.1).
- Illustrations, direction B "Soft duotone" (picked by Mickey): `js/art.js` holds the drawings (outline in currentColor, accent wash, accent detail). `h({text})`, `setText`, `btn`, sheet titles, context menus, toasts and the swipe menu turn a leading emoji in a label into its drawing (`artLabel`); `<option>` text just drops the emoji. Tabs, settings tabs and the bell call `art()` directly. 1.13.1 restyled the What's new scenes in `js/wnArt.js` the same way (CSS only: `.sf` is an accent wash with an ink outline).
- Number pad: the empty state used the class `empty`, which picked up the global `.empty` padding and made the amount area taller at $0.00. Renamed to `is-zero`.

## Dec 10 (later): 1.13.2 — automatic updates, What's new banner, text-only notes
- **Updates install themselves:** `registerSW` in `js/pwa.js` activates a waiting service worker (`SKIP_WAITING`) and reloads only when the person isn't busy (`setBusyCheck` in `js/app.js`: open sheet/scrim, amount pad, searchable select, Plaid, budget reorder, a field with typed text, a sync or bank pull running); it checks every second and on focusout. It also checks for updates when the app comes back to the front. The "An update is ready / Reload" toast is gone.
- **What's new banner:** after an update, `announceIfUpdated` shows a banner at the top (`showUpdateBanner` in `js/whatsnew.js`, class `.wn-toast`): "Updated to X · What's new ›". Tap = the unseen releases' notes; swipe (left, right or up) or ✕ = dismiss. Regular toasts (bottom) don't replace it.
- **Text-only release notes:** `openWhatsNew` is one scrolling text list, newest first, with "All updates" when showing only the new ones. `js/wnArt.js`, the slide carousel and the demo/illustration CSS are gone. **Each release: append `{ version, slides: [{ title, body }] }` to `RELEASES`; no pictures or demos.**
- Release: app 1.13.2, `?v=1132`, cache `tooz-shell-v41`. No Worker change. (1.13.1, from another session, had redrawn the What's new scenes; 1.13.2 removes them because Mickey asked for text-only notes.)

