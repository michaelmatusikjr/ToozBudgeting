
- 2026-12-18 (1.57.2): list cards: transactions by-day rows, Activity rows and bank sync rows are cards; day headers are accent pills (css/polish.css).
- 2026-12-21 (1.59.5): reconcile sheet starts pending/uncleared rows unchecked (`startsTicked` in js/views/accounts/reconcile.js).
- 2026-12-21 (1.59.6): reconcile "actual balance" prefills with the posted-only total.
- 2026-12-21 (1.60.0): every delete shows an Undo toast (`withUndo` in js/views/budget/move.js). A bank import is not undoable and clears undo history (older snapshots would remove its rows, which the server no longer holds).
- 2026-12-21 (1.61.0): the "what changed" pill (js/changepill.js, js/changes.js): a second line in whatever toast follows a change, or its own; one category counts old to new, several say "N categories updated · See"; card payment categories only when nothing else moved. Only bank-pending rows sit apart ("Pending at the bank"); typed uncleared rows stay in date order with their dot.
- 2026-12-21 (1.62.0): new transaction sheet: keypad opens with it (touch); account, date, transfer and note fold under "More"; a suggested category showing at Save counts as confirmed (bank and CSV imports unchanged).
- 2026-12-21 (1.63.0): payee by location (js/places.js). A new purchase on a touch device fills an empty payee when exactly one saved spot's payee is within 100 m; saving a purchase dated today saves the spot. Device-only (localStorage, per budget), never synced; the payee sheet has "Forget saved location".
- 2026-12-21 (1.67.1): sheets sit above the docked keypad (`.pad-open`, `--pad`). A new purchase has "Don't use location": it drops a nearby fill and saves no spot for that entry.
