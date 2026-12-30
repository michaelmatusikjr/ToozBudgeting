# Fixes from the third review (2.58.0)

A review of the held 2.58.0 found 17 flaws. Mick: "Fix all 17 first" (Dec 29). Numbers are the review's. "Both" is the Guide and the full app.

## Money
- C1 (both): the bank's record joins a payment or transfer entered here, also when it comes as pending first (`findManualMatch`, `findPendingMatch`, `known`). Payments and transfers have 7 days to match, the rest 3.
- C2 (both): a walk through the months stops only where something changes (`walkMonths`), so an old date can't end it early. `js/ui/askdate.js` asks before a date more than two years back or a year ahead is saved or imported.
- C3 (both): a payment from an account since deleted still counts, and its entries are locked (`accountGone`).
- C4 (both): a card's balance takes a minus in Reconcile and when a card is added, in setup too (`MINUS_CARD`).
- C5 (both): `resolveDuplicatePair` removes both halves of a payment.
- C6 (full app): a locked entry saves only a changed note or category.
- C7 (both): on the keypad a new number over a minus is a plus, and the +/- key shows (`openPad`).
- C8 (both): a payment or transfer in a file that matches one already here starts skipped and names it (`reviewRows`). A purchase of the same amount is still added.
- C9, C10, C11 (both): `docs/sync-join.md`.
- Credit on a card: whatever makes or uses it (a payment, income, an adjustment, a starting balance, another card) moves Ready to Assign (`overpaid`).

## Alerts and screens
- C12 (both): the money check allows for a card line with no category yet and for a payment whose bank side is missing, which has its own alert. Fix on the + menu shows the alert's words first.
- C13 (full app): the account and category pages reopen with the saved numbers.
- C14 (Mick: "A: Archive only"; both): `hasHistory`. Delete is only for an account with nothing but its starting balance.
- C15 (both): `js/csvtable.js` finds the headings below a summary, reads files without headings by what is in the columns, and files split by semicolons or tabs. A file whose first row works as headings is read as before.
- C16 (Mick: "A: Starts empty"; both): Pay says what is owed, and "Use $100.00" fills it in. A payment isn't stopped at the bank balance; more than is owed says so.
- C17 (Guide): `urgentFirst`.

## Tests
`tests/round3.test.mjs`, `tests/twophones.test.mjs`. Before release: long random chains of every action on made-up budgets, with bank records, files and two or three phones (one on 2.57.1), checking the money after each step.

## Fourth review (2.58.1)
Mick: "Fix all three" (Dec 30).
- A payee's archived or deleted category is not filled into new purchases (`payeeSuggestedCategory`); the payee screens still show it.
- History has no Undo on a line with an archived or deleted category (`canUndoMove`).
- History refuses to undo a move whose money has been used (`undoOverspends`). Undoing a cover still works.
