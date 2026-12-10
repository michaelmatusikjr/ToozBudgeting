# ToozBudgeting – guide for Claude sessions

Budgeting PWA (plain HTML/CSS/vanilla JS ES modules, no build step) + a Cloudflare Worker (`worker-bank/`, D1 `toozbudgeting-bank`) for sign-in, household sync and bank (Plaid) data. Live at GitHub Pages from `main`. `HANDOFF.md` holds the history and the current state: read it only for the part you're changing.

## Rules that must hold
- **This repo is public.** Never commit YNAB exports, backups, tokens or other personal data. `YNAB_API_TOKEN` is an env var: never print it.
- **No Worker deploy, no D1 migration and no live D1 change without Mickey's OK on that step.** No database backup (he declined).
- Keep queries on live D1 small and indexed (`household_id`, `seq`, `id` or `kind`): D1's free tier has daily read/write limits that have been hit before.
- Never lose budget data: destructive actions get Undo or a confirm; imports are validated.

## How to work
- Work directly in this session on the working branch; no subagents unless asked. Read only the files the change needs.
- Tests: `npm test` (node unit tests, seconds; run `npm install` once) and `npm run lint`. Add a `tests/*.test.mjs` for new logic. Check visible UI changes in a browser (Playwright is preinstalled) with a screenshot.
- **Release** (Mickey's standing OK for app releases): bump `APP_VERSION` in `js/util.js`, the `?v=` cache-bust in every import/HTML (e.g. `1132`), and `CACHE` in `sw.js`; add the release to `RELEASES` in `js/whatsnew.js` (plain text, no pictures); every new app file goes in `sw.js`'s precache list. Commit, then fast-forward `main` (`git push origin <commit>:main`). Add a short dated section to `HANDOFF.md`.
- The app updates itself (no Reload button) and shows a What's new banner after an update.
- Pull requests still need Mickey's OK.
