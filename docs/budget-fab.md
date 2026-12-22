# Budget + button and the shared pop-in style (1.26.0)

Dec 14: Mick picked option 2 of three ("Floating + button") to replace the sideways-swipe wheel. He liked the pop-in and wants that motion used across the app.

## + button (touch screens)
- `js/actionMenu.js`: `actionFab({ side, getItems })` builds the button; `openActionMenu` puts the scrim, the actions and a × copy of the button in `.am-wrap` on `<body>` (so a re-render can't drop an open menu). Tap opens; press, slide 12 px, then light up the action under the finger and let go to run it; release on nothing leaves it open for taps. Escape and the scrim close it.
- `js/views/budget/render.js` adds it when `!hoverUi()` (mouse keeps the `.bud-actbar` row) and not reordering, plus `.am-fab-room` before the totals so the last row can scroll clear of it. Actions are sorted nearest-the-button first: Transaction, Auto-Assign, Category, Group, History.
- Corner: device key `actionSide` (Settings › This device › Budget + button), default `right`; `actionSide(ctx)` in `js/views/budget/shared.js` re-renders once a saved left corner loads.
- The sideways swipe, `js/arc.js` and the swipe hint are gone.
- Smoke: steps 50–52 open a touch phone page and tap the button and an action.

## Shared pop-in style: `css/motion.css`
- Tokens on `:root`: `--pop-ease` (cubic-bezier(.3,1.45,.5,1), a small overshoot), `--pop-dur` .34s, `--pop-fade` .2s, `--pop-step` 38ms between items, `--pop-from` translateY(18px) scale(.6), `--pop-out-dur` .16s.
- Class `pop-in` on anything that appears; `style="--pop-i:N"` staggers a group (0 first). Class `pop-out` to leave (`pop-unfade` keyframes for a plain fade-out, as the scrim uses) (remove the element after about 200 ms). Set `transform-origin` toward where the thing comes from.
- Reduced motion turns both off. Don't put `pop-in` on something every render recreates (the + button itself has none for that reason), or it bounces on every edit.

## App-wide pop-in (1.27.0, Dec 14)
Mick asked for the same pop everywhere things appear. `js/ui/motion.js` does it with the classes above:
- `popScreen(appRoot, nav+month)` runs after every `ctx.render()`. When the screen differs from the last paint, the visible row-sized pieces of `#view` (or the sign-in/setup screen) pop in, 38 ms apart, capped at 8 steps. A repaint within 700 ms continues where it was (negative `--pop-i`); later repaints (sync, edits) stay still. The alerts panel pops on the paint that first shows it.
- `openSheet` pops the sheet up from its bottom edge and staggers its contents; `toast` and `openContextMenu` pop too (small items grow from 60%).
- `popIn` takes `pop-in` off after the move ends, because a held animation would override a swiped row's transform. `.pop-row` (rows, scale .92) and `.sheet.pop-in` (rise 36 px) tune `--pop-from` in `css/motion.css`.
- Unit test `tests/motion.test.mjs`; smoke step `22b-pop-in` checks rows pop, the classes come off, and reduce motion skips it.

## 1.27.1 (Dec 14): the bottom of the Budget page
Mick's iPhone showed the totals floating ~40 px above the tab bar (`.view` bottom padding is `--tabh` + 24 px, more than the real tab bar) with the + button over the Available total. Now `.view:has(> .bud-view)` pads exactly `--tabs-h` (0 on desktop), the + button lives inside `.bud-totals` (absolute, 10 px above it), and `.am-fab-room` is 78 px so the last row ends above the button. Smoke step 50 scrolls to the end and checks all three.

## Dec 22 (app 1.68.0): + in the bottom bar
Mickey moved it to the middle of the tab bar (side nav on wide touch screens) so it covers nothing. On Budget it opens the menu; elsewhere it opens a new transaction. The corner setting is gone. Code: `js/app/addbutton.js`.

## Edit categories screen (Dec 22, 1.72.0)
Mick picked a separate screen over the in-place reorder mode (`js/views/budget/arrange.js`). The + menu has one "Edit categories" entry instead of Add category / Add group; holding a category or group offers it too. Changes save as you drag; Cancel restores only the order, so added categories and groups stay.
