# Go-live history (Dec 4–10, finished)

Moved from HANDOFF.md. Kept for the record; nothing here is waiting.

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

- Dec 28: a push to `main` can publish the commit before it. After a release, check that the newest Pages deployment (`gh api repos/{owner}/{repo}/deployments`) has the pushed sha; if not, the next push to `main` publishes it.
