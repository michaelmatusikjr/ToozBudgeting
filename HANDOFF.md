# Handoff: ToozBudgeting go-live

Written Friday, Dec 4, 2026, 11:49 AM CT, for picking this up in Claude.

## Where the code is

- Repo: `https://github.com/michaelmatusikjr/ToozBudgeting` (public).
- Work only on branch `parity-build`.
- This branch includes the YNAB-style credit-card change, commit `19e1f5b`.
- `main` is the live GitHub Pages site and is untouched. Do not push to `main`, merge into `main`, or open a pull request unless Mickey approves that exact step.

## What Mickey wants next

He wants to go live, and he wants to start over with fresh data from YNAB. He declined backing up the live database, because he is fine losing what is in it and replacing it with the YNAB import.

The next step is a review, not a production change: open this branch locally and load the YNAB import file with Settings → Import Backup, so Mickey can look at it. Loading a backup replaces everything in that copy of the app. Do that only in a local copy. Do not load it into the live app.

After he has reviewed it, the production steps below each need his OK at that moment.

## Go-live order

Stop before each production step and get Mickey's OK.

1. **Review the import locally.** This is the next step. Not a production step.
2. **Skip the live-database backup.** Mickey said "Not yet, don't back up the database," and then said he wants to start fresh from YNAB.
3. **Read-only check for old category-level access.** The roles migration `worker-bank/migrations/0005_budget_roles_activity.sql` stops and changes nothing if any membership or pending invite has a `categories` key in `scopes`. If any exist, stop and ask Mickey per person.
4. **Deploy the Worker** (`toozbudgeting-bank` in `worker-bank/`). Do not deploy until he says so.
5. **Run the roles and activity migration.** The plan once called this `0004`, but the file is `0005_budget_roles_activity.sql`. `0004_link_sessions.sql` already shipped. The file is not safe to run twice.
6. **Check each person's access** against the roles mapping.
6b. **Drop the old Daily Tracker link tables:** `worker-bank/migrations/0006_drop_app_links.sql`, after the 2.2.0 Worker is live. This deletes the sealed Daily Tracker sign-in keys stored there. Needs Mickey's OK like the other live steps.
7. **Merge `parity-build` into `main`**, with a What's New entry and a version bump. GitHub Pages publishes `main`. Current app version is `1.5.4` in `js/util.js`. Cache-bust query is `?v=154`. Service worker cache is `tooz-shell-v18`. Bump those together when this ships.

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

Two calculation choices already accepted:

- On the same day, purchases and refunds are ordered before payments, so an imported ledger stored newest-first does not treat a same-day purchase as card credit.
- For the funded-move calculation only, a negative spending-category balance from an earlier month is treated as 0. The spending category on screen still carries that negative balance forward.

## What already matches, and what does not

On the imported data, with this app code, December 2026 payment-category available matches YNAB for the current plans:

- Sapphire 4,351.07
- Chase Freedom Unlimited 271.44
- Amazon Chase 631.06
- Target RedCard 0 (the card itself is a credit)
- Kaylynn2026 QuicksilverOne 159.87

Account and card balances in the import match YNAB.

Still open, and left alone on purpose:

- **Ready to Assign gap.** In Matusik Budget, December Ready to Assign in the import is 771.57, while YNAB To Be Budgeted is 1,607.58. The difference is a steady 836.01 from September 2026 onward. This is separate from the payment-category fix. Do not "fix" it by adding card spending into Assigned.
- **Activity list.** Clicking Activity on a payment category opens transactions categorized to that payment category. The funded move is included in the activity number, but it is not a transaction, so the list does not show it.
- **Archived Kaylynn's Budget 2025.** Four payment-category months differ, the largest by 278.40, because card payments were imported as uncategorized negative expenses. That is an import-mapping issue, not the app change. Leave it unless Mickey asks.

Mickey has said mismatched data matters less than the app being right. The payment-category blocker for loading the import is fixed. The Ready to Assign gap is something he should see during the local review, not a reason to change the credit-card rule.

## Tests

```
npm test
```

Last result after merging `main` (Dec 4): 211 passed, 2 failed. Both failures are `tests/backup.test.mjs` and one test in `tests/notify.test.mjs`, which read `ref-testdata.json` from the folder above the repo. That file only existed on the earlier machine; with it present they passed.

## Not part of go-live

A separate delight review of ToozBudgeting is queued for later. Do not start it unless Mickey says go.

## Rules for whoever continues

- Branch: `parity-build` only.
- No push to `main`, no merge, no pull request, without Mickey's OK on that step.
- No deploy, no migration, no live D1, without Mickey's OK on that step.
- No database backup. He declined it.
- Do not load the YNAB import into production until the new app is live and he says to load it.
- Do not commit YNAB data or tokens. This repo is public.
