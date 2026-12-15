# Aesthetic review (Dec 15) and its fixes

A full look at every screen and workflow on a phone-sized touch screen and a desktop window, with the sample budget, the setup wizard and the Ink and Dusk themes. Mickey goes through the findings one item at a time: for each, a couple of options (with mockups when it is about looks), he picks, then it is built and released.

Rule from Mickey: no emoji anywhere in the UI.

## Done
- **1. First steps after setup (1.34.1).** Bug: the card never showed. Option A (just fix it). Notes in `docs/ui-review-fixes.md`.
- **2. Typeface (1.35.0).** Option B, "signature": the phone's own font for everything, Fraunces (one weight, 600) only for the big moments: Ready to Assign, the month and page title in the header, total cash balance, sheet titles, sign-in and setup headings, the category sheet's figures. Same-width digits app-wide. All of it lives in `css/type.css`, loaded last. Source Sans was shipped but never used, so its files and `@font-face` rules were removed.
  - The bigger Ready to Assign leaves less room for the month, so the month button fits the longest month ("September 2026") with a five-figure amount from 320 to 430 px wide: 15 px under 400 px, and the short form ("Sep 2026") at 360 px and under (`.mo-long` / `.mo-short` in `js/app.js`).
  - With a mouse and at least 600 px, the Budget's number columns are 96 px and Activity stays on one line (it used to wrap "−" above the amount).
- **3. How Available reads (1.36.0).** Mickey picked both A (pills) and C (spending bars), each a switch in Settings › Appearance, saved per device (`availPills`, `spendBars`), both on until turned off. `js/budgetlook.js` sets `avail-pills` / `spend-bars` on `<html>` (first Budget render, and on a change in Settings); styles in `css/3-budget.css` after `.bud-avail`. Pills: green with money, amber when the goal is short (`.short`, not when overspent), solid red overspent, gray at zero. Bar = spent ÷ (spent + what's left) this month; overspent is a full red bar; no bar when nothing was spent. The Budget snapshot's activity counts spending as positive (`spendFill`, tests in `tests/budgetlook.test.mjs`).

- **4. One way to close a sheet (1.37.0).** Option B: every sheet (`openSheet` in `js/ui.js`) and the alerts and shortcuts panels close with one round 32 px button in the top corner showing a drawn X (`close` in `js/art.js`; style `.sheet-close` in `css/1-base.css`). `closeLabel` now only names the button for screen readers. Editing sheets keep their bottom Save and the Discard changes check.

## Still to go (from the review)
Global: matching dropdowns, plain wording for errors and dates, account balance underlines, toasts that cover the + button, Dusk's accent in the header, an emoji and symbol sweep (↕ ▼ ↩ ✕ ✓ and the raw emoji left in the note marker and setup error, plus a test).
Screens: Budget (goal badge cuts off names, $0 rows, empty new budget), Transactions (date headers, cleared mark, one row per transfer), Accounts (net worth, smaller Add buttons), sheets (Reconcile dates and buttons, keypad look, category sheet warning), Settings (theme previews, cut-off labels), alerts panel, desktop (wider layout, Transactions as a table, hover buttons over amounts), sign-in and setup.
Workflows: first run, adding a transaction, Auto-Assign with nothing to do, finishing a reconcile.
Bigger ideas: Ready to Assign that counts down and celebrates $0, month in review, days of buffer, payee icons, spending calendar, motion between screens.
