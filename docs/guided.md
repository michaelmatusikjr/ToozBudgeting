# Guide tab (test), 1.77.0

Mickey asked (Dec 23) for a test "guided budget": the card idea from the church site concept, over the same budget. Off by default; Settings › Device › Guide tab turns it on for this device (`guidedTab` in the device store). When on, a Guide button joins the bottom bar and a plain launch opens on it. It takes over the whole screen; Full app leaves it.

- One white card to read, gold cards to choose, tabs for the cards behind, quick-access pills along the bottom. Every change goes through the app's usual sheets, so there is no second copy of any money logic.
- Store welcome: at a spot saved in `js/places.js` (device only) Start shows a pin button per store; its card shows what's left in the categories that payee spends from. Spots are learned only by turning on "Save this location" on a new purchase, or by "I'm at a store: remember this spot". Location is only asked for once a spot exists.
- Code: `js/guided/` (screens are data in `screens.js`), `css/guided.css`, `css/guide-looks.css`, `tests/guided.test.mjs`.

## Removing it
Delete `js/guided/`, `css/guided.css`, `css/guide-looks.css`, `tests/guided.test.mjs` and this file; drop their lines in `sw.js` and `index.html`; in `js/app.js` remove the `guided` lines (import, `applyHash`, the early branch in `paintInner`, the bar item, `initGuided` in `boot`); remove the "Guide tab (test)" line and import in `js/views/settings/page.js`. `opts.payee`/`opts.categoryId` in `openTx` and the `runAlertAction` export can stay or go.

- 1.77.2 (Dec 23): colors came from the selected theme (Mickey), until 2.6.0.
- 1.78.0 (Dec 23): review deck (`review.js`; set-aside cards return on the next review), later-month funding (`future.js`), and tapped notifications open the review when the tab is on (`sw.js` marks them `~n`; `push.js` picks the card). Removal also means that `~n` mark in `sw.js`, the `tapped` lines in `applyHash`, and the `openFunding` export.
- 1.79.0 (Dec 23): review cards show hand-offs (`docs/asks.md`). Removal also means the `ask` branch in `push.js`.
- 1.80.0 (Dec 23): Can I spend shows the six categories with the most purchases in 90 days, then Show all (Mickey picked this; no group pills).
- 1.80.1 (Dec 23, Mickey): no fixed six. Used more than twice a month (90 days, or the history there is), at most 12, ties in the arranged order; top 6 if none pass. Cutoffs are `FREQUENT_PER_MONTH` and `FREQUENT_MAX` in `js/guided/data.js`.
- 2.0.0 (Dec 23): version number raised for the Guide tab; no code change. The tab stays off by default.
- 2.1.0 (Dec 23): search opened on the Guide tab opens Guide cards where one exists (category, Accounts; `ctx.guideOpen`); Recent covers 7 days, a two-sided move once. Removing the tab also means the `fromGuide` lines in `js/search/screen.js`.
- 2.2.0 (Dec 23): detail cards in `js/guided/cards.js` (transaction, account or card, payee, group, archived category, search matches), each with one Edit; Mickey picked "All details, one Edit". Screens, settings and people stay on the regular screens. Removal also means `sumSigned` and the `ids`/`label` in `countRow` (`js/search/find.js`).
- 2.2.1 (Dec 23, Mickey): a transaction tapped on the category sheet is shown before editing: the Guide card over the Guide, the details sheet elsewhere (`view` in `js/views/budget/catsheet.js`). Removing the tab also means its `guided` branch.
- 2.2.3 (Dec 23, Mickey): pull-to-sync waits until the Guide card is scrolled to its top (`scrolledDown` in `js/pullsync.js`); the 7-day list has sticky date headers (`.gd-day`).
- 2.2.4 (Dec 23, Mickey): bottom pills are Full app and Settings only. Add, Fix and Transactions are reached from the menu card (I bought something, Needs you, What happened?) and search.
- 2.4.0 (Dec 23): Guide settings in `js/guided/settings.js` (Mickey picked six topics, About at the bottom of the main card). Search results for settings open these cards. `full()` opens a regular Settings section for bigger jobs. Removal also means the `openCustomTheme` export.
- 2.4.1 (Dec 23, Mickey): the Alerts card holds the bank alert switches; before, it opened the Device tab, which shows nothing about alerts once they are allowed.
- 2.4.2 (Dec 23, Mickey picked "Folder"): square corner under the first tab; reading-only cards scroll inside (`.gd-scene.inner`); date bands tinted from the theme accent.
- 2.6.0 (Dec 23, Mickey): five looks replace the theme-colored one: Atelier (default), Private bank, Liquid glass, Instrument, Card stack, chosen under the Guide's Look card only and kept per device (`guideLook`). ToozDaily has the other five of the ten on https://claude.ai/artifact/HWoJpGJSiuAvyxc1sSuw7v (Editorial, Bento, Conversation, Orbit, Color fields). Each look is a block in `css/guide-looks.css` (tokens on `.gd`) plus its motion in `motion.js`; `looks.js` also colors the status bar. Removal also means those files and `paintChrome` in `js/app.js`.
- 2.6.1 (Dec 23, Mickey): sheets, pickers, search and toasts over the Guide match the look. `looks.js` puts the look's colors on `<body>` while the Guide is up (the tokens a look doesn't name come from `deriveCustom`); leaving the Guide removes them, so the full app keeps its theme.
- 2.7.0: each look draws its own sync animation: `css/guide-sync.css` restyles the parts of `js/syncthread.js`; a new look needs a block there.
- Dec 23 overlap fix: in the Guide the thread is an in-flow row of `.gd-top` (top of `css/guide-sync.css`), not an overlay.
- 2.9.0 (Dec 23, Mickey): review cards show up to three of the payee’s most used categories as pills (`.gd-cats`), leaving out the one on the Approve button.
- 2.11.0 (Dec 23, Mickey): accounts are listed busiest first, on the Guide and the Accounts screen (`js/accountorder.js`: transactions in the last 90 days, then all time). Not part of the Guide test: keep it on removal.
- 2.12.0 (Dec 23, Mickey): "A new store" under "I'm at a store" makes a payee with no purchase (`added: true`, so pruning keeps it; synced with the household, the spot stays on the phone). Such a payee has Remove payee on its sheet while unused.
- 2.13.0 (Dec 23, Mickey): Reconcile sits beside Edit on the account card (he picked "Button on the account"; the full app already had it on the account page).
- 2.13.1 (Dec 23): rows with no payee on the Reconcile screen are named Card payment, Transfer or No payee (not part of the Guide test).
- 2.13.2 (Dec 23, Mickey): the docked keypad over the Guide matches the look: `--pad-*` colors and key shapes under `body[data-look]` in `css/guide-looks.css`.
- 2.14.0 (Dec 23, Mickey): Has location filter on Payees; spots per payee (up to 10) are counted on the payee sheet (`placeCounts`).
- 2.15.0 (Dec 23, Mickey picked "One question at a time"): purchases are entered on Guide cards (`js/guided/purchase.js`): amount (the usual keypad), store, then check and save. The same check card edits a saved spending or income; splits, transfers, card payments and locked ones keep the full form. Both save through `js/views/transactions/savetx.js`, which stays if the tab is removed, as do the `amount`, `isRefund`, `accountId`, `date` and `note` options of `openTx`.
- 2.16.0 (Dec 23, Mickey): locations have names (a spot is `[lat, lng, name?]`, on the device only), asked for after every save. `js/spots.js`: name sheet, one location (rename, Open in Maps, remove), Saved locations grouped by payee (Settings › Budgets and the Guide's Budgets card).
- 2.16.1 (Dec 23, Mickey): Card stack keeps its order while scrolling (a press transform was lifting the touched card); only a tap raises one.
- 2.17.0 (Dec 23, Mickey): Start no longer opens on the store. Nearby stores are pin buttons (`.gd-stores`), shaped per look (Mickey picked the round ones, then asked for each look's shape). A category on the store card starts Guide entry with payee and category set.
- 2.18.0 (Dec 23): money moves are question cards in the same style (`js/guided/move.js`). Fund my goals, Fund its goals and splitting across several categories keep the full sheets.
- Every step of a purchase or money move has Back and Cancel where the Full app and Settings pills were (Mickey, Dec 23); the keypad ✕ on the first amount cancels too.
- 2.18.1 (Dec 23, Mickey): picked buttons on the check card take dark text in the dark looks; the smoke check measures their contrast in all five.
- 2.19.0 (Dec 23, Mickey picked "Simple list"): the check card is one row per fact and must fit a 390x750 screen in every look (the smoke check measures it).
- 2.19.1 (Dec 23): account dropdowns, in the Guide and the full app, list busiest first within banks and cards (`js/accountorder.js`). Not part of the Guide test.
- 2.20.0 (Dec 23, Mickey): a new location within `NEAR_METERS` (100 m) of another payee's asks "same place?". Yes copies its coordinates and name; payees with identical coordinates and name share it (rename changes all, remove only that payee). Unnamed spots never link.
- 2.20.1 (Dec 23, Mickey): Guide pop-ups and long-press menus match the look (`body[data-look]` in `css/guide-looks.css`; `toast()` skips the shared pop there). The full app is unchanged.
- 2.21.0 (Dec 23, Mickey): the check card has "Save this location", off for every purchase. "Split or transfer" opens the full form with `advanced` (no keypad, More open) and returns to the card unless saved.
- 2.22.0 (Dec 23, Mickey picked "A line per category" and "Simple list"): splits and transfers are Guide cards (`js/guided/split.js`), and a payee's Edit is too (`js/guided/payee.js`, from the payee and store cards). Payee changes save as they are made, with Undo.
- 2.23.0 (Dec 23): People is Guide cards (`js/guided/people.js`; shared `parts.js`, and `load.js` for server data). Invites ask one question per card.
- 2.24.0 (Dec 23): transactions are Guide cards: the list, filters and picking several (`js/guided/txlist.js`), duplicates and card payment matching (`js/guided/txfix.js`), reached from Recent spending › All transactions. The changes themselves are in `js/views/transactions/bulk.js`, shared with the full list; it stays if the tab is removed. Keeping one of a duplicate pair now offers Undo in both places. The Guide's filters are its own, apart from the full list's.
- 2.25.0 (Dec 23): accounts are Guide cards (`js/guided/account.js`); Reconcile and the harder archive/delete cases still open the full sheets. New list cards use `js/guided/parts.js`.
- 2.26.0 (Dec 23): looking back is Guide cards (`js/guided/history.js`): Past months and one month, category and group history, and the activity log with its entry, filter and export. Charts and "How am I doing?" still open the full sheet until Mickey picks a design. Removing the tab: the `savedActivity` and other exports added in `js/views/activity.js` can stay.
- 2.27.0 (Dec 24, Mickey picked drag bars for splits, replacing "A line per category"): a bar per line in the Guide and the full sheet (`js/splitshare.js`, `js/views/transactions/splitbar.js`). Lines nobody typed share what the typed ones leave.
- 2.28.0 (Dec 23): Budgets, Banks and CSV import are Guide cards (`budgets.js`, `banks.js`, `csvimport.js`). Bottom buttons live in `js/guided/bar.js` (Mickey: no Settings button inside settings; edits and flows show Cancel); a screen opts in with `bar` on its view.
- 2.31.1 (Dec 24): the transaction cards use the shared bottom bar (`bar.js`); Cancel leaves picking several.
- 2.28.1 (Dec 24): the activity filter card uses the shared bottom bar with `bar: "back"`.
- 2.29.0 (Dec 24): reconciling is a Guide card (`js/guided/reconcile.js`), with the full screen's ticking and suggestion rules.
- 2.30.0 (Dec 24, Mickey picked "Dates instead of charts"): How am I doing? is Guide cards (`js/guided/trends.js`), with the math (`reachDate`, `extraDays`) in `js/insights.js`. The full app keeps its charts.
- 2.31.0 (Dec 24): categories and goals are Guide cards (`js/guided/categories.js`): list, add, edit, goal, leftover money, drag to order, groups, archive. Both forms save through `js/views/budget/catsave.js`, which stays if the tab is removed, as does the `.gd-lead` scroller line in `shared.js`.
- 2.32.0 (Dec 24): the payee list and merge suggestions are Guide cards (`js/guided/payeelist.js`), reached from Settings, Budgets, Payees. Words to strip and reset lists stay on the full screen.
- 2.33.0 (Dec 24): restore, erase, server address and the payee reset lists are Guide cards (`js/guided/upkeep.js`); blocked archive and delete cases are too (`js/guided/closeacct.js`).
- 2.35.0 (Dec 24): full-app sheets over the Guide are dressed as Guide cards (`css/guide-sheets.css`); alerts, search results and category lists open Guide cards instead of full tabs.
- 2.36.0 (Dec 24): Assign by hand, the money check alert and the accounts list no longer leave the Guide.
- 2.36.1 (Dec 24, Mickey): press and hold a row in the Guide's transaction list starts selecting (`hold` in `txlist.js`); Select several stays.
- Same release (Dec 24, Mickey): the Start button "What happened?" is now just "Recent spending".
- 2.37.0 (Dec 24, Mickey): the category card has a small "spent this month" line (`view.note`); a month in a category or group history opens that category's month (`catmonth` in `history.js`), not the whole budget's.
- 2.38.1 (Dec 24): a pull-down whose screen redrew under the finger left the sync line stuck (Guide and full app). `js/pullsync.js` now listens for the touch on the touched element.
- 2.38.0 (Dec 24, Mickey picked "Next goal bar"): Start opens on days of buffer in place of "What do you need?" (`bufferLead` in `js/guided/trends.js`; goal steps and the last month-end comparison in `bufferProgress`, `js/insights.js`, same figure as Insights).
- 2.38.2 (Dec 24, Mickey): the buffer card's line is in dollars ("$X more gets you to 90 days"); days left to the goal are never tied to winning back last month's drop. The full app has no such line.
- 2.39.0 (Dec 24, Mickey): the buffer card (`js/guided/buffer.js`) rotates three messages every 6 s with no swipe or arrows (his choice); a tap still opens Trends, with a "See trends" hint. With Reduce Motion they change without animation. Room for more messages: add to the list in `bufferLead`.
- 2.39.1 (Dec 24, Mickey): the buffer card changes every 10 s, not 6 ("too fast").
- 2.39.2 (Dec 24, Mickey): Trends › Get more buffer shows the dollars for one more day, week and month of buffer (`bufferSteps`), no dates, each with a smaller monthly cut that saves it up (at most a tenth of monthly spending).
- 2.39.3 (Dec 24, Mickey): Guide settings hold only what changes the Guide (the full app colors, Available pills and spending bars are full app only). The full app Settings mentions the Guide only at its on/off switch; its What's new leaves out notes that name the Guide.
- Dec 24: the Guide's What's new leaves out slides tagged `full: true` in `js/whatsnew.js` (full app only). None of the notes listed then needed the tag.
- 2.39.4 (Dec 24, Mickey: "takes up way too much space"): "See trends ›" is now "Trends ›" on the card's title line, adding no height.
- 2.40.1 (Dec 24, Mickey picked Clear navy, then Spheres): Liquid glass redrawn; its colors, backdrop, tiles and sync animation are in `css/guide-glass.css`.
- 2.43.0 (Dec 25, Mickey picked category tiles): the review card puts payee and amount on one line, the suggested and likely categories are tiles with what's left (`.gd-tiles`, last tile opens all categories), and Details, Ask someone and Later are a button row (`.gd-keys`). Mockups: project files `guide-review-card/`.
- 2.44.0 (Dec 28, Mickey): on a review card whose payee contains "Amazon", the payee name is a link (`.gd-out`) to Amazon's Your Transactions page (`AMAZON_TRANSACTIONS` in `review.js`). The address has not been opened signed in.
