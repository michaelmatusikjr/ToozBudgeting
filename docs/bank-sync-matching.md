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
