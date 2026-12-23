# Bank sync: matching bank charges to ones already in the budget

All in `js/bankmap.js` (`applyBankBatch`). Tests: `tests/bankmap.test.mjs`, `tests/pending-swap.test.mjs`.

## Order for each posted charge from the bank
1. **Pending swap.** Only a pending bank record (`bankPending`) is replaced, and only by a posted charge (Mickey's rule, Dec 14). Plaid's `pending_transaction_id` link first; with no link, `findPendingMatch`: same account and direction, close name, within 7 days, amount within 30% (at least $3), closest amount wins. The pending record is updated in place, so category, memo and split stay (splits are rescaled by `updateTransaction`). Reconciled records only get the bank fields.
2. **Typed-in, exact.** `findManualMatch`: same amount, within 3 days. Bank fields only.
3. **Typed-in, new amount.** `findTypedMatch`: expense or income, not reconciled, same leeway as the pending swap. Date and amount take the bank's values (Mickey, Dec 14: tips and grocery substitutions).
4. Otherwise a transfer pair or a new transaction.

The sync line counts swaps and names one amount change ("Newk's changed from $50.00 to $58.40"), or counts several.

Pending charges come in unless an owner turns Include pending off in Bank settings (stored as `bankLinks.skipPending`). The old `includePending` field is ignored: the old default saved `false` into every budget, so a deliberate off couldn't be told apart and all budgets read as on.

## Log
- Dec 14, 1.21.0: pending swap without a bank link, typed-in charges matched at a new amount.

## Waiting for an account choice (1.28.3, Dec 14)
- A transaction is held when its bank account has no target in this budget's `bankLinks`. Held batches go back to the server inbox and come back on every pull. Each pull now saves `waitingAccounts` ({ plaidAccountId: count }) in device `bankState`.
- Bank sync lists only the accounts Plaid shares now. An account the bank stopped sharing (for example after a reconnect with fewer accounts ticked) could still have older transactions waiting with no dropdown, so they waited forever. Such accounts now get a row under their bank, from the names kept in `bankLinks`, while they have waiting transactions. Picking any choice, Don't bring these in included, pulls again.
- 1.29.1: every remembered account of a connected bank stays listed, even with nothing waiting, so a Don't bring these in choice can be changed later.
- Option text: `h(..., { text })` turns a leading emoji from the app's icon list (💳, 🎯, …) into a drawing, and in `<option>` drops it. User-named things in dropdowns use `{ plain }`, which keeps the name as typed.
- Dec 15, 1.34.0: pending charges on by default (Mickey). Charges skipped while it was off were acked and won't come back; no back-fill (Mickey declined). Pending charges come in uncleared; the posted swap (or a pending record turning posted) sets cleared, and a pending update never un-clears. Transfers stay cleared as before. Pending ones already imported before 1.34.0 keep their cleared mark.

## Dec 15: Not cleared yet, Merged from, wrong account (app 1.39.0)

Mickey: pending and uncleared are one idea; no phone notices for pending.
- **Not cleared yet** (`js/views/transactions/list.js` › `notClearedSection`): every listed row that isn't cleared, reconciled or a starting balance moves into a shaded section above the list, closed each time the app opens (`ctx.ui.unclrOpen`), count on the header, "N pending at the bank" under the title. A typed entry shows the hollow uncleared dot; a row with `bankPending` shows the hourglass drawing (`art("pending")`) instead. Posting clears it (1.34.0), so it drops into the list.
- **Merged from** (`js/bankmerge.js` › `mergeNote`, shown by `txInfo.mergeSides` in View details): when a bank charge merges into a typed entry (manual match, typed match, wrong-account merge), the entry's original `{ by (addedBy), accountId, amount, date, payee }` is saved once in `tx.merged.entry`; `tx.merged.bank` holds the bank's latest version and follows pending to posted. Records the bank created alone get none. Older merges (bankId on a non-`plaid-` id, no `merged`) show only the bank side. "Entered by" names the person from `/household/members`, or "You".
- **Wrong account** (`wrongAccountPairs`): a bank-created charge (`plaid-` id, last 30 days) and an uncleared, unreconciled typed entry of the same type and amount on another account, within 4 days, nearest date, one pair each. Bell only (`panelOnly`), Mickey's pick. The sheet (`js/views/transactions/wrongacct.js`): Merge moves the entry to the bank's account, takes the bank's date, amount, cleared and bank fields, keeps its category, memo and payee, and deletes the bank's record (Undo on the toast); later bank updates find it by `bankId`. Keep separate adds the bank record id to the entry's `keepApart`.

## Dec 17: bank sync rows in Activity (app 1.53.0, Worker 2.5.6)
A bank-source activity event now stores `after = {bankRows, bankMore}` (worker-bank/src/activity-bank.js, max 200 rows, one per record: added / updated(linked) / removed). Tapping it opens js/views/banksyncdetail.js. Older syncs have no rows and open the old detail. No migration.

## Dec 18: placeholder for a missing card-payment side (app 1.57.0)
A card payment that arrives from the bank (`plaid-` id) gets the other side made at once (`ensurePaymentPartner`) with `placeholder: true`, `placeholderAt`, uncleared. The bank's own record merges into it as a typed-in exact match (5 days for placeholders; exact amount only, Mickey) and `mergeFields` drops the flag. Unknown bank account on a card payment: the bell's unmatched alert opens `askaccount.js`. Deleting a placeholder leaves the real side unmatched. A placeholder older than 3 days raises the alert again.

## Dec 21: hold a card-payment half until its match arrives (app 1.58.4)
When a card-payment half's other account can't be resolved (bank side: no card found; card side: no paying account) and no equal-and-opposite half is in this pull (`opts.peers` carries the other batches' transactions), `mustHold` puts it back in the server inbox as a held batch (`stats.holdPay`, not `held`, which means waiting for an account choice). Each pull retries it; after 7 days (`HOLD_DAYS`) it comes in as before (ask-account alert). Pending halves never wait. Known-account halves still get a placeholder partner. No migration.

## Dec 21 (later): Waiting for match (app 1.58.9)
`mustHold` now holds every unmatched bank card-payment half, even when both accounts are known, so bank sync no longer creates placeholders. Counterpart = an equal and opposite half in this pull (`opts.peers`) or an unlinked typed-in side. `stats.holdList` feeds `ctx.ui.holdPay` (also saved in device `bankState.holdPay`); `js/views/transactions/waitmatch.js` shows it above Not cleared yet, and picking the other account re-runs the half through `applyBankBatch` with `opts.pairWith`. Placeholders still exist for hand-picked ones and old data.

## Dec 22 (app 1.67.2): no guessed categories
Mickey: a bank charge whose payee has no default or suggested category comes in with none. Plaid category hints (which filed most shops under Furniture/household) were removed. Charges imported before keep their suggestion.

## Dec 23 (1.76.1): Waiting for match row layout

The waiting rows have no date, so they use their own two-column grid (`.tx-wait`). The shared `.tx-list > .tx` grid starts with a 46px date column, and rows without named areas get squeezed into it.

## Dec 23 (1.77.1): Undo of a hand match
The list is derived at render (`stillWaiting`: held halves not in the budget), so Undo shows the row at once; it used to wait for the next pull. A pull that acks an already-matched half clears undo history, so Undo can't drop a transaction the server no longer holds.
