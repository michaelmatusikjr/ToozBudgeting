# Desktop: mouse and keyboard ways in (1.23.0, Dec 14)

On a phone, some actions are reached only by swiping or long-pressing. On a computer (`hoverUi()` in `js/ui.js`: `(hover: hover) and (pointer: fine)`) the same actions show as follows. A touch screen gets none of these elements, so the phone is unchanged.

- **Transactions rows** and **reconcile rows**: `js/rowacts.js` adds labeled buttons (Delete is a trash icon) that show on hover over an outlined, tinted row, built from the row's own swipe actions (`rowActionOrder`: Edit, Details, Clear, Select, Delete last). Styles: `css/7-later.css`, section "mouse".
- **Long-press menus** (budget categories and groups, accounts, archived accounts, payees, Settings budget cards): `bindContextMenu(..., { moreIn })` adds a ⋯ after the row's name that shows on hover. Right-click and the ⋯ open the menu anchored at the pointer (`openContextMenu({ at })`).
- **Budget sideways swipe wheel**: `budgetActionBar()` in `js/views/budget/render.js` shows the same actions as one row of buttons in its own band, sticky just under the header (`--top-h`, measured in `js/app.js`).
- **Custom keypad**: while `openPad` shows, a window keydown listener (removed in `closePad`) maps keys through `padKey()`: digits and the number pad type, + − × ÷ work, Backspace, Enter saves, Delete clears, Esc discards. "." and "," are ignored because entry is cents-first (1250 = $12.50).
- Undo and redo were already on the desktop sidebar and Ctrl+Z.
- 1.24.1 (Dec 14): Mick asked for the hover buttons as in the options mockup (labeled, outlined row) and a single sticky Budget action row.
- 1.24.4 (Dec 14): the Budget buttons were stretched because `.bud-act` is already the Activity cell's class; they are `.bud-abtn` now. `.view` is centered beside the sidebar at 960px and up. The browser smoke check measures both at 1250px.
- 1.24.5 (Dec 14): at 960px and up the header row is a 3-column grid as wide as the app column (bell, centered month, Ready to Assign), with larger controls; the Budget buttons are centered. The smoke check measures the centering.
