# Aesthetic review (Dec 15) and its fixes

A full look at every screen and workflow on a phone-sized touch screen and a desktop window, with the sample budget, the setup wizard and the Ink and Dusk themes. Mickey goes through the findings one item at a time: for each, a couple of options (with mockups when it is about looks), he picks, then it is built and released.

Rule from Mickey: no emoji anywhere in the UI.

## Done
- **1. First steps after setup (1.34.1).** Bug: the card never showed. Option A (just fix it). Notes in `docs/ui-review-fixes.md`.
- **2. Typeface (1.35.0).** Option B, "signature": the phone's own font for everything, Fraunces (one weight, 600) only for the big moments: Ready to Assign, the month and page title in the header, total cash balance, sheet titles, sign-in and setup headings, the category sheet's figures. Same-width digits app-wide. All of it lives in `css/type.css`, loaded last. Source Sans was shipped but never used, so its files and `@font-face` rules were removed.
  - The bigger Ready to Assign leaves less room for the month, so the month button fits the longest month ("September 2026") with a five-figure amount from 320 to 430 px wide: 15 px under 400 px, and the short form ("Sep 2026") at 360 px and under (`.mo-long` / `.mo-short` in `js/app.js`).
  - With a mouse and at least 600 px, the Budget's number columns are 96 px and Activity stays on one line (it used to wrap "−" above the amount).

## Still to go (from the review)
Global: color and weight for Available amounts (pills), one way to close a sheet, matching dropdowns, plain wording for errors and dates, account balance underlines, toasts that cover the + button, Dusk's accent in the header, an emoji and symbol sweep (↕ ▼ ↩ ✕ ✓ and the raw emoji left in the note marker and setup error, plus a test).
Screens: Budget (goal badge cuts off names, $0 rows, empty new budget), Transactions (date headers, cleared mark, one row per transfer), Accounts (net worth, smaller Add buttons), sheets (Reconcile dates and buttons, keypad look, category sheet warning), Settings (theme previews, cut-off labels), alerts panel, desktop (wider layout, Transactions as a table, hover buttons over amounts), sign-in and setup.
Workflows: first run, adding a transaction, tapping Available, Auto-Assign with nothing to do, finishing a reconcile.
Bigger ideas: Ready to Assign that counts down and celebrates $0, progress bars in category rows, month in review, days of buffer, payee icons, spending calendar, motion between screens.
