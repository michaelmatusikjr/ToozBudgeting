# ToozBudgeting – guide for Claude sessions

Budgeting PWA (plain HTML/CSS/vanilla JS ES modules, no build step) + a Cloudflare Worker (`worker-bank/`, D1 `toozbudgeting-bank`) for sign-in, household sync and bank (Plaid) data. Live at GitHub Pages from `main` (repo `michaelmatusikjr/ToozBudgeting`). Mickey installs it to his iPhone Home Screen and tests there.

## Where to look
- **`CODEMAP.md`** (generated) lists every app and Worker file with its size, purpose and section markers or exports. Find the file there, then read only the part you need; don't open a whole large file to find one function.
- **`HANDOFF.md`** is the current state and an index of topic notes in `docs/`. Open only the topic you touch. Money math rules (credit cards, Ready to Assign) are in `docs/money-rules.md`.
- `worker-bank/README.md`: Worker setup, API and migrations. `tools/`: code map, size check, YNAB compare, YNAB import (`docs/ynab-import.md`).

## Rules that must hold
- **This repo is public.** Never commit YNAB exports, backups, tokens or other personal data. `YNAB_API_TOKEN` is an env var: never print it.
- **No Worker deploy, no D1 migration and no live D1 change without Mickey's OK on that step.** No database export file.
- Keep queries on live D1 small and indexed (`household_id`, `seq`, `id` or `kind`): D1's free tier has daily read/write limits that have been hit before.
- Never lose budget data: destructive actions get Undo or a confirm; imports are validated.

## New features: three options first (Mickey, Dec 11)
Before building anything new (a feature, a new screen, a change to how the app fundamentally behaves), propose **3 options** and ask Mickey to choose: 2 proven approaches and 1 boundary-pushing idea. For each, a few sentences on how it feels to use, what's on screen, and risk and cost (small / medium / large). Recommend one and build only after he picks. Small things (implementation details, naming, refactors, polish, bug fixes, changes he already spelled out) don't need options.

## Keep the code small (Mickey, Dec 11)
Agents pay for every byte they read, so these hold for all new and changed code. `node tools/check-size.mjs` enforces them at each release.
- **App and Worker files under ~30 KB.** When a file gets close, split it into a folder of parts and keep the old file as a short one that re-exports the same API (as `js/views/budget.js` and `worker-bank/src/auth.js` do). Splits are pure moves: no logic change in the same commit. Mark sections of a large file with `// ---------- name ----------` so the code map can point into them.
- **Comments explain why, an invariant or a data-safety rule. Nothing else.** No version history or restating the code; history lives in git and `docs/`. A file starts with one comment line saying what it is (the code map shows it).
- **Docs under ~20 KB.** Add a new topic file in `docs/` and a line in `HANDOFF.md` instead of growing a doc.
- **Each one-time migration lives in its own file**, with a comment saying when it can be removed.
- **Logic checks go in Node unit tests** (`tests/*.test.mjs`, `worker-bank/test/*.test.mjs`). A browser check (`tests/browser/`) only for what needs a real browser, with a one-line reason at its top.
- **The app keeps the last 10 releases** in `RELEASES` (`js/whatsnew.js`); drop the oldest when adding one.
- A file that breaks a rule fails the check unless `tools/size-baseline.json` covers it. Entries there are added only with Mickey's OK and reason, can't grow, and are removed once the file meets the rule.

## How to work
- Work directly in this session on a working branch; no subagents unless asked. Read only the files the change needs.
- Tests: `npm test` (node unit tests, seconds; run `npm install` once) and `npm run lint`. Add a test for new logic. Check visible UI changes in a browser (Playwright is preinstalled) with a screenshot.
- **GitHub Actions** (`.github/workflows/tests.yml`) runs the tests, lint and size check ("Tests") and a browser smoke check ("Browser smoke": `tests/browser/smoke.mjs` restores the sample budget and opens every screen; screenshots in the run's artifacts) on every push and pull request. Chromium can't be downloaded in cloud sessions, so use this for the browser check. Read the results with `gh api repos/michaelmatusikjr/ToozBudgeting/commits/<sha>/check-runs`. Both must pass before a release.
- **Version numbers** (Mickey, Dec 23), for `APP_VERSION`: the first number goes up for a big change in how the app works or feels, the middle for a new feature, the last for a fix. The numbers to the right of the one raised go back to 0.
- **Release** (Mickey's standing OK for app releases): bump `APP_VERSION` in `js/util.js` and `CACHE` in `sw.js` (imports carry no `?v=` tag: the service worker fetches network-first with no-cache, and one URL per module keeps one copy of each module); add the release to `RELEASES` in `js/whatsnew.js` (plain text, no pictures; keep the last 10); every new app file (JS in any folder, CSS) goes in `sw.js`'s precache list (`tests/sw-shell.test.mjs` checks). Run `node tools/codemap.mjs` and `node tools/check-size.mjs` (a failure stops the release: fix it or ask Mickey for an exception). Commit, then fast-forward `main` (`git push origin <commit>:main`). Add a short dated note to the matching `docs/` topic file.
- **Server deploy** (each one needs Mickey's OK): Actions › **Deploy server** › Run workflow (`.github/workflows/deploy-server.yml`), with an optional migration file name from `worker-bank/migrations`. It runs the tests, saves a D1 Time Travel restore point (the bookmark is in the run's notices; restore with `wrangler d1 time-travel restore toozbudgeting-bank --bookmark=<id>`), runs `schema.sql` (creates only what's missing) and the migration, deploys, then checks `/health` reports `ok` and the new `VERSION` (bump it in `worker-bank/src/routes/config.js`). It needs the repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Code on `main` doesn't change the live server until this runs.
- The app updates itself (no Reload button) and shows a What's new banner after an update.
- Pull requests still need Mickey's OK.
