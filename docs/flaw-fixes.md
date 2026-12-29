# Fixes from the Dec 28 flaw test

Mick had both apps tested and asked for every flaw found to be fixed (Dec 28). Numbers are the tester's.

- 2.52.0 (Dec 29): restoring a backup or erasing the device clears Undo and Redo (2; `fresh` in `ctx.commit`). A split shows on the Guide's check card and is saved from there, however the split card was left (3; `keepLines` in `split.js`). Once the payee is known, a new entry moves to the account last used there, else the usual one, unless an account was picked by hand (6; `accountForPayee` in `fields.js`, Guide and full app). An unfinished new entry is kept on the phone, per budget and person (`js/guided/entries.js`, up to 5 for 30 days), and Start offers the newest (12). Cancel and Save drop it; Back and Start over don't. Edits of saved transactions are not kept. Removing the Guide tab also means `forgetEntries` in `js/app.js`.
