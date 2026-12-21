# Universal search (1.49.0)

Opens with two fingers swiping down anywhere (a Search bar follows the fingers; past the mark it opens, earlier it springs back), from the Budget + menu's Search pill, or Ctrl/Cmd+K on a computer. Design choices: Dec 16 with Mickey.

- `js/search/find.js`: pure. `searchAll(budget, text, { members, isOwner, today })` returns ranked `rows` and an `archived` list; each row's `go` says what a tap does. Amount and date readings match the Transactions search box (12.50 exact, 12 containing, "dec 15", 12/15, month names).
- `js/search/screen.js`: the screen (page blurs, nothing shows until you type) and `runResult`, which opens the category sheet, group sheet, filtered Transactions, payee names sheet, Activity log for a person, a Settings card or a screen. People come from `/household/members`, fetched once per 10 minutes and only for household owners.
- `js/search/gesture.js`: the two-finger swipe. Fingers must stay about the same distance apart, or it is a pinch. One finger at the top still syncs (`js/pullsync.js`).
- Payees get one row with a Names button (1.51.8: transactions first, solid panel, type above the name; a payee also matches by its original names). Transactions show a count row and the latest three. Archived categories and accounts sit in a collapsed Archived header at the bottom.
- Not tested on a real iPhone yet: the two-finger swipe was checked with synthetic touches only.
- 1.49.2: the + menu's Search item runs inside the tap (`sync: true` in js/actionMenu.js) so iOS raises the keyboard.

- 2026-12-21 (1.59.1): a whole number in either search box matches its range by trailing zeros (2000 → 2000–2999.99, 38 → 38–38.99; `js/amountrange.js`, chip `amount_range`). A decimal still means exact.
- 1.59.2: a whole number also matches an amount's digits without the point (12640 finds 126.40).
- 1.59.3: amount labels read $64.xx, $2,1xx.xx, $2,xxx.xx (rangeLabel).
