# Fixes from the second review (2.58.0)

Mick asked for a second round of tests, read how each fix would work, and said "Fix all 33" (Dec 29). Numbers are the review's. "Both" is the Guide and the full app.

## Transfers and card payments
- B1, B3, B6 (both): `lockedOtherSide` stops a delete when the other half is reconciled. Changing the account of several at once skips transfers and card payments. A changed From or To moves the money on both sides.
- B2 (both): a payment moved to another card takes its other half along (`replaceTransaction`): the old half goes and a new one is made, so a bank link on the old half goes too.
- B5 (both): money moved from a card to a bank account reaches Ready to Assign (`inflowsOf`), and the card owes it. It counts as Income that month.
- B28 (both): Pay on a card's page starts a transfer to it from the account that last paid it (`payingAccount`).

## Importing a file
- B4 (both): on a card, money in is a card payment when it reads like one, else a return, never income. A payment already entered is matched, not added again.
- B10, B15 (Mick: 15A; both): one saved entry answers for one row. A row that only looks like a saved one says "Might repeat" and is still added. After saving, a return never matches a purchase, and different stores are asked about only when one entry came from the bank or a file (`fromFile`). Files from before 2.58.0 left no mark.
- B20 (both): money in has a plus, spending a minus.

## Budget
- B7, B8 (Mick: 8A; both): archiving takes back this month's money and every later month's (`heldAhead`). `toggleArchive` sends an overspent category to Cover it first.
- B9 (both and setup): the keypad keeps a typed minus where `allowNegative` is set.
- B14 (both): a date goal's months include the target month. What is already in this month doesn't shrink its share, and a goal due this month asks for all that is left.
- B16, B30 (Mick: 16A; both): only this month says what is left, as Ready to Assign. A leftover in another month may be assigned in a later one.
- B18 (Mick: "Reword it"; both): `accountSources` lists Ready to Assign and what each category holds. `closeAccountBalance` can take money from earlier months, so a month's assigned amount can go below zero.
- B19 (Mick: "all taken care of on one card"; Guide): one review item, `over`. New asks from it use the key `over`; the full app's, and older ones, keep `over:MONTH:CATEGORY` and show on the same card.
- B22 (full app): a new goal needs its amount (and month) before Save. A goal saved empty before doesn't hold up other changes.
- B23, B24, B25 (full app): the average is over the last 3 months, or since the budget began; bars start at $0; days of buffer round down.

## Lists, names and looks
- B11 (Mick: "Any tapping outside of the bubble just closes the bubble."; Guide): `js/ui/bubble.js` puts a clear layer under the bubble. Undo ignores the first third of a second.
- B12 (Mick: 12A; both): `splitQuestion` asks before one category replaces a split.
- B13 (full app): changing only the account keeps a split.
- B17 (both and setup): a new card says "Nothing is set aside yet. Assign money to pay it."
- B21 (both): in one account's list, transfers and adjustments count in the net and the day totals (`oneAccount`).
- B26 (both): names keep their capitals after an accent, and searches ignore accents (`plain`).
- B27 (setup): a name is settled without a repaint, so one tap on Continue goes on. Not tried on an iPhone.
- B29 (both): Transfers is in the Type filter. B31, B32 (Guide): the review count is plain text; an amount never breaks. B33 (both): zero has no sign.
