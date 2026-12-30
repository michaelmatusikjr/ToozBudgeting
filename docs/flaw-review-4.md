# Fixes from the fourth review (2.58.2)

A review of 2.58.1 found 17 flaws. Mick: "Fix all 17" (Dec 30). Numbers are the review's. "Both" is the Guide and the full app.

## Money
- D1 (full app): the import sheet reads the budget at each step and imports into it as it is then. A category deleted meanwhile is left empty.
- D2 (both): each entry in `rolloverChanges` carries its own limit, `max`, read with `rolloverLimit(cat, mk)`. The first change also writes what counted before it, as month "" (`rolloverFrom`). An entry without `max` is from before 2.58.2 and uses `rolloverMax`, so nothing moved on the update. `rolloverMax` stays the newest limit, for older versions; what such a version saves can't change an entry that has its own.
- D3 (both): `cardKeeps`. Archive and Delete are off a card's payment category while the card is open. Archiving a card that owes nothing archives it too and gives back what it held; restoring the card brings it back. If it still holds what the card owes, or is short, it stays and can be archived by itself after the card.
- D4 (both): `cantBePayments`. Select several leaves payment categories out when a selected line is on a card or is money in; `setTxCategory` refuses them too.
- D5 (both): `balanceTicks`. Rows ticked by hand keep that; only the rest are unticked to match a balance.
- D6 (full app): the month in review leaves card payment categories out of Spent and the top three.

## Screens
- D7 (setup): a sync that brings no budget leaves setup on screen (`setupOpen`).
- D8 (Guide), D15 (both): a Spender sees the buttons for adding, their own transactions that need something, and what they are asked about. Undo and Redo go over their own transactions only (`spenderBack`).
- D9 (full app): the sheets for archiving an account with money left or below zero close on Cancel and before a transfer.
- D10 (full app): `js/app/monthroll.js`. A month opened on purpose stays, and an open sheet is waited for.
- D11 (full app): `monthCardSeen` is saved with the budget and on the device, with no Undo step.
- D12 (both): `answeredStay` in `js/mutate/transactions.js`.
- D13 (full app): `openSheet({ asksIn })` asks before closing on something typed in that part.
- D14 (setup): `unfinished` stops Continue at a goal or limit without its amount or month. The category forms ask for a limit's amount too.
- D16 (Guide): `payee.added` is kept on load.
- D17 (full app): the category sheet uses `fmtActivity`; Reconcile colors money in green on bank accounts.

## Tests
`tests/flaws4.test.mjs`. Before release: long random chains with bank records and files, checking that totals add up and that no limit change moves an earlier month; phones on 2.58.1 beside this version; each fix in a browser.
