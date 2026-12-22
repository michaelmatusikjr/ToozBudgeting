
- Dec 20 (1.58.6): a sheet that sends you to another tab passes ctx.go a third argument { label, nav, reopen }; the header then shows a back arrow (js/app/backnav.js) that reopens the sheet. Used by the payee and category sheets. Mick picked option B (arrow, no swipe).

## Move money (1.70.0, Dec 22)
`js/views/budget/movesheet.js`: the source sits sticky at the top with an arrow to a tick-and-slide list of every category (several at once, tap an amount to type it). Short categories start with what they need. Several moves apply as one History entry.

## Phone header (1.74.2, Dec 22)
With the bell gone, below 960 px the month label stretches between its arrows and page titles sit at the left (css/3-budget.css, .hdr-row).
