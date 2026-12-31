# When two devices change the same thing

`js/syncjoin.js` (used by `js/store.js` and `js/sync.js`, since 2.58.0). The server is unchanged: it keeps the latest
version of each record and doesn't look inside.

- **Which records:** assigned amounts, notes, budgets, categories, groups, accounts, cards and payees (`JOINED`).
  Transactions stay whole: the later save wins, and `loneHalves` clears a transfer or payment half left on its own.
- **Order:** a sync pulls first, then pushes, and repeats (up to four rounds) while someone else writes in between.
- **`own`:** each device keeps its last 60 edits of a record. For an assigned amount an edit is the amount moved, or
  the typed number. For the rest it is the fields it changed and what they were before.
- **`seen`:** which versions of other devices a copy already includes. It travels in the record's `dev` stamp
  (`device~m|t` + up to three times 4 characters of device and 8 of time, 64 characters at most), which the server and
  older apps store without reading. `m` means only moves, `t` means a typed amount is included, `0000` stands for a
  version from an older app.
- **Joining:** when the server's version doesn't include some of this device's edits, they are added again: moves are
  added to the amount, a typed amount wins over an older one, and changed fields are put onto the other version. If both
  changed the same field, the later change stays (since 2.81.0 only where the next section doesn't hold it).
- **Counted once:** filling goals and covering overspending from Ready to Assign, when two devices do it at once.
- **Older apps (2.57.1 and before):** they keep syncing. Until a device updates, its own saves can still replace the
  other one's, as before.

## Changes that contradict (2.81.0, server 2.15.0)

`js/conflicts.js`; card in `js/conflictcard.js`, wording in `js/conflicttext.js`. Mick: hold it for a budget owner, who
picks one; the other is undone.

- **Same detail or typed amount, or a purchase deleted and edited:** the one that synced first stays; the other waits in
  a `conflict` record (`clashOf`). The bank's own pending swap is never held, nor are transfers and card payments.
- **Deleted while used:** after a pull, an owner's device brings the category, group, account or card back and files
  the deletion as the waiting choice (`findStrays`). **Archived while used** is the same for purchases dated on or
  after the archive.
- A purchase is never erased by choosing a deletion: it loses its category, or the account is archived instead.
- Devices not yet updated ignore `conflict` records and still overwrite.
