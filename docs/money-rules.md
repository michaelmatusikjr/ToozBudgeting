# Money rules: credit cards and YNAB parity

Binding decisions for the money math (`js/calc.js`, `js/mutate.js`). Moved from HANDOFF.md.

## Credit-card decision (done)

Mickey approved changing ToozBudget to YNAB-style credit cards. He is not holding the old JSX behavior for this.

Approved behavior, implemented in `19e1f5b`:

- Funded card spending moves into that card's payment category. The move is calculated. It is not written into Assigned, so a card purchase does not lower Ready to Assign.
- The payment category means cash set aside to pay the card. Compare it with what the card owes. It can differ from the card balance.
- One payment entry records both the checking side and the card side, unless the other side already exists.
- An opening card balance does not reduce Ready to Assign and does not zero the payment category.

Do not put the funded move back into Assigned. Assigned comes out of Ready to Assign.

Checks for new entries, covered by `tests/card-funding.test.mjs`:

1. Checking 1,000, assign 100 to groceries, 100 grocery purchase on the card: Ready to Assign 900, groceries 0, payment category available 100.
2. Then one payment of 100: checking 900, card 0, Ready to Assign 900, payment category available 0.
3. Groceries had only 40, card purchase 100: groceries -60, payment category available 40, Ready to Assign unchanged.
4. Opening checking 10,000 and card balance 500: Ready to Assign 10,000, payment category available 0.

Calculation choices (accepted):

- On the same day, purchases and refunds are ordered before payments, so an imported ledger stored newest-first does not treat a same-day purchase as card credit.
- For the funded-move calculation only, a negative spending-category balance from an earlier month is treated as 0.

Added Dec 4 (Claude, approved by Mickey), checked against YNAB's own numbers:

- **Overpaying a card:** the part of a payment beyond what the card owes leaves the card in credit. The payment category is charged the whole payment, and that extra part goes back to Ready to Assign, as in YNAB (`cardOverpaid` in `js/calc.js`). A card in credit shows "$X credit" on Accounts.
- **Card overspending resets:** a category overspent on a card starts the next month at 0, and that part stays as card debt (`creditOverspent`). Cash overspending still carries forward as before.

## What already matches, and what does not

Checked Dec 4 against the YNAB API (read-only). The import matches YNAB exactly: every transaction, split line, category, monthly assignment and month's income, for Matusik Budget and Kaylynn2026. The only things missing are 4 transactions entered in YNAB on Dec 3, after the export (H-E-B 23.14, Amazon 21.63, Walmart refunds 21.04 and 64.89). Add them by hand after loading.

With the two card rules above, the app now matches YNAB:

- Matusik Budget Ready to Assign 0.00 (YNAB 0.00; December alone 1,607.58, with 1,607.58 assigned to January Mortgage). The old 836.01 gap was eight card overpayments.
- Kaylynn2026 Ready to Assign 6,043.67 (YNAB 6,043.67).
- Money in budget accounts plus card credit equals categories plus Ready to Assign at every month end, except a month that ends with card overspending (as in YNAB).

Still open, and left alone on purpose:

- **Activity list.** Clicking Activity on a payment category opens transactions categorized to that payment category. The funded move is included in the activity number, but it is not a transaction, so the list does not show it.
- **Archived Kaylynn's Budget 2025.** Card payments were imported as uncategorized negative expenses. Import-mapping issue; leave it unless Mickey asks.


## Target history (Dec 14, 1.29.0)
- A target change counts from the month in view, or this month when a past month is in view (`goalChangeMonth`). Earlier months keep theirs. Stored in `cat.goalHistory` as `[{ month, goal }]`; the first entry has month `""` (the target before the first recorded change). `cat.goal` stays the newest entry, for older app versions. Code in `js/goalhistory.js`.
- Everything that reads a target for a month uses `goalFor(cat, mk)`: goal checks, Fund goals, Auto-Assign, a date goal's rollover cap (the month it rolls from), the ran-over alert (this month).
- Leftover money: `effectiveRollover(cat, mk)` is the rule for a month and `rolloverLimit(cat, mk)` the most it keeps. Change them only with `rolloverFrom`, which leaves earlier months alone.
- The old text list `goalChanges` is no longer added to; the Goal tab and the category page (since 1.29.2, with Target history) show it as Earlier changes (its lines have no year, so they weren't turned into months).
- No server change: a category's fields sync as one record.

## One funding sheet (Dec 22, 1.74.0)

- Auto-Assign and the goal rings open `js/views/budget/fund.js` (logic in `js/fundone.js`). A ring ticks only its goal. It replaced separate Fund goals, Auto-Assign and one-goal sheets. Move money stays separate.
- Sources, in order: Ready to Assign; later months, furthest first (within one: no goal, savings, date goals latest due first, monthly; ties by the most it can give); this month's categories, most first, only if ticked (Mick: largest to smallest). Never: card payment categories, archived, a goal's own money.
- The sheet shows "Paying from" and picks just enough itself; "Change where it comes from" lists every source. A date goal or monthly target keeps enough to stay on track (keep slider).
- Goals fill in the last dragged order, else monthly (screen order) then date goals soonest due.
- Applies with `applyFunding` (one History line, one Undo). Refuses if Ready to Assign would end below zero.
- When the month's goals are all funded and money is left: savings goals, next month's goals, or leave it. "Fund all future months" is gone.
- The line under the month no longer mentions short goals (Mick, 1.74.1); Auto-Assign is offered whenever a goal is short.
- 1.32.1 (Mick, Dec 14): the sheet's total and Move stay at the bottom (`.fg-foot`, sticky inside `.sheet-body`) while the lists scroll; shared with Fund goals and Cover overspending.

## Suggested categories don't count (Dec 29, 2.54.0)
- Mick picked "Suggest only": an expense with `categoryConfirmed === false` counts as uncategorized (`countedCategory` in `js/calc.js`, and the category activity views). The stored id is only the suggestion, so no data migration.
- Review cards offer `suggestionFor` (the payee's suggestion now, else the stored one) as a tile marked Suggested.
- 2.59.1 (Dec 30, Mick asked why; both): a card purchase waiting for its category no longer makes "payment is short" (`cardWaiting`, `ccMismatches`). Picking the category sets the money aside, so covering it first set it aside twice. The short amount, both cover sheets and the "will be short" line leave it out. It still shows under "need a category", and a category without the money still makes the card short once picked. `tests/card-waiting.test.mjs`.

## Extra money on a card (Dec 30, 2.60.0)
- Mick picked C of three mockups: when a card's payment category holds more than the card owes, its page (Guide and full app) says "$75.00 more than you owe" with "Move it", and the account lists say "extra". It opens the usual Move money from that category, with nothing filled in. The full app's card page also says what is set aside.
- `cardAside` in `js/calccheck.js`: this month's Available of the payment category minus what is owed now (a credit counts as 0). It matches the two numbers on the page, so purchases still waiting for a category keep their cover until picked. Extra comes from money assigned to the card, cash back filed to Ready to Assign, or a balance correction.
- Someone who can only view sees the line without "Move it".
- 2.60.1: money that an entry already in the budget will use isn't extra. A payment dated next month still needs its money this month, so `cardAside` takes the lowest spare amount from this month on; a refund waiting for its category leaves the set-aside money once picked, so it is left out. Before, Move it could take money the card needed.
- 2.65.0 (Mick: "it should open the move sheet with only the amount that is more than what is owed is able to be moved", "just like a cover overspending workflow"; both): Move it has its own card in the Guide (`js/guided/moveextra.js`) and uses the linked cover sheet in the full app (`openMoveExtra`, with other `words`). Only the tapped card gives, no slider passes its extra, and nothing is picked at first. To move more, the usual Move or assign money.
- 2.65.0 (Mick picked "C: How many cards" of three; Guide): Start's My accounts says "1 card has extra" (`cardsWithExtra`), and nothing when no card has.
- 2.66.0 (Mick: "stays quiet" while categories aren't selected, "offers to fix it when it is obvious why it happened", otherwise "identify what is causing the overage and present that to the user"; he picked "A: Alert with the reason" of three; both): `js/cardextra.js` finds why a card has extra. It walks back month by month, so extra that was moved out since no longer counts, and gives each month's rise to that month's credits (cash back, correction, transfer), newest first, then to money assigned. A credit that matches card-payment spending from a bank within 5 days is a payment marked as cash back (`makePayment` joins the two), and a pair waiting in Review duplicates is named there instead of in the general duplicates alert. Those two count as "fix now" (`extrafix`); plain extra (`extra`) can wait and never pops up on the phone. A duplicate purchase never makes extra: both sides rise.

2026-12-31, 2.80.3: an earlier month's overspending drops off once later money makes up what carried on (`overspentMonths`); card debt it left shows as a short card payment, also when the card is paid and the payment category is below zero (`ccMismatches`). A date goal past its month asks for nothing (`goalNeedOf`); the Guide asks for a new date (`js/guided/goaldate.js`).
2026-12-31, 2.80.4: when the card owes nothing, that alert says it was paid more than was set aside.
