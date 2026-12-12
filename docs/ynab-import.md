# YNAB import from a start month (Dec 11)

Mickey wanted real YNAB data to test with, starting Sept 1, 2026, without loading the whole history (Cloudflare's daily
D1 limits). He picked a GitHub secret over an in-app import screen.

- **Run it:** Actions › Import YNAB › Run workflow (`.github/workflows/ynab-import.yml`). `preview` reads YNAB and writes
  nothing; `load` saves a D1 Time Travel restore point, then writes the new budget. A load needs Mickey's OK each time.
- **Secret:** `YNAB_API_TOKEN` (his YNAB personal access token, added by him). Load also uses the Cloudflare secrets.
- **Public log:** shows pass/fail only. Counts, totals and differences go into a report encrypted to the run's
  `report_key` (RSA public key, base64 PEM); the session that ran it keeps the private key and decrypts the `REPORT:` line.
- **What it builds** (`tools/ynab-import/convert.mjs`): a new budget beside the existing ones, with fresh ids (prefix
  `y<time>-`), so it never clashes with the Dec 4 import. On-budget accounts only. Each account gets a Starting Balance
  the day before the start (YNAB balance minus everything from the start on). Each category's money at the start
  (YNAB's balance − budgeted − activity in the first month) becomes the previous month's assignment; later months keep
  YNAB's assigned amounts. Bank-to-card transfers become linked payments. Monthly targets come along; dated goals don't
  (Tooz caps rollover at a dated goal's target, YNAB doesn't).
- **Hidden categories** (Dec 12): left out, as Mickey asked, unless one still holds money or has a transaction from the
  start on (those go to a "Hidden Categories" group so the budget still matches YNAB). Groups left empty are left out.
  Mode `remove-hidden` takes unused hidden categories and empty groups out of an earlier import's budget (named in
  `name`), as tombstones like an in-app delete, after a restore point and on Mickey's OK.
- **Check** (`tools/ynab-import/check.mjs`): every account balance, every category's Available in each month from the
  start through today, today's Ready to Assign and the money check must match YNAB, or the load stops (input
  `allow_mismatch` overrides).
- **Cost:** about 3 D1 rows written per record (table plus two indexes). Remove a test budget with Settings › Delete budget.
- **Auto-Assign test budgets** (Dec 12): mode `test-budgets` adds two made-up budgets ("Auto-Assign test" and
  "Auto-Assign test (expired goal)", `tools/ynab-import/testBudget.mjs`) after a restore point, so Mickey can walk through
  Auto-Assign on his phone. No YNAB data. Each run adds new copies; mode `remove-test-budgets` deletes them the way Settings › Delete budget does.
