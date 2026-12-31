# Coming up and the whole year (2.59.0, Dec 30)

Mick picked two ideas from the fourth review, from mockups: bills "Checked against your budget", and the year with "Months on top, categories below", in the Guide too. He asked for both to go live once tested on made-up data.

## Coming up (both)
- `js/bills.js` (pure, `tests/bills.test.mjs`) finds bills in past purchases; nothing is typed in or stored. Monthly, every 3 or 6 months: 3 payments. Yearly: 2 payments about 12 months apart, within 15%.
- Changing amounts count only when the payee is nearly all of its category or has a utility's name, so stores stay out. The guess is the same month last year, or the average of the last three, in whole dollars. A steady bill uses its latest amount.
- A bill not seen by its day stays 7 days as "not seen yet", then moves to its next date. Two misses and it's gone.
- `comingBills(budget, today)` holds each bill against its category's money in the bill's month, earliest first. A month with nothing assigned yet is "not checked yet", never short.
- Not a bill puts `notBill: true` on the last payment, so it syncs. It never touches an amount.
- Guide: tile on Start, `js/guided/coming.js`. Full app: top of Insights, `js/views/coming.js`. The Guide's Move money opens empty, as everywhere in the Guide; the full app's is filled in.
- A Spender sees the list and I paid it, not Move or Not a bill.

## The whole year (both)
- `js/year.js` (pure, `tests/year.test.mjs`) uses `budgetHistoryData` and `spentByCategory`, so its figures are the ones in Past months and Budget history. Averages count finished months only.
- Guide: Plan, Past months, Your whole year (`js/guided/year.js`). Full app: Insights (`js/views/yearcard.js`), with tappable months and a spreadsheet of the year.

`tests/browser/coming.mjs` opens both in the browser check.


2026-12-31, 2.80.2: a short bill's amount includes what its category is already over (`over` in `js/bills.js`), counted once per category. A Spender's new store locations carry `by`, and only those offer rename and remove to them (`spotLocked` in `js/spender.js`); spots saved before this have no `by`, so a Spender can't edit them.
