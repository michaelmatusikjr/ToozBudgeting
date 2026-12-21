
- 2026-12-18 (1.57.2): list cards: transactions by-day rows, Activity rows and bank sync rows are cards; day headers are accent pills (css/polish.css).
- 2026-12-21 (1.59.5): reconcile sheet starts pending/uncleared rows unchecked (`startsTicked` in js/views/accounts/reconcile.js).
- 2026-12-21 (1.59.6): reconcile "actual balance" prefills with the posted-only total.
- 2026-12-21 (1.60.0): every delete shows an Undo toast (`withUndo` in js/views/budget/move.js). A bank import is not undoable and clears undo history (older snapshots would remove its rows, which the server no longer holds).
