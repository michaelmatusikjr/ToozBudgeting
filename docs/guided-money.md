# Guide: assigning and moving money

Earlier notes on this are in `docs/guided.md`.

- 2.51.0 (Dec 29, Mickey): Move money covers goal funding, so "Fund the goal", "Fund a later month" and "Fund my goals" are gone; Cover it still uses the money bar (`pour.js`). With Ready to Assign as "from", Auto-assign goals adds a month's unmet goals prefilled in the saved order (drag to change), savings goals at $0, then offers the next month while money is left (`autoRows`, `nextAuto` in `moveplan.js`). It takes only from Ready to Assign; the old Fund my goals also pulled from later months.
- 2.51.0: the added-category list takes several at once ("Select several" or a long press); a plain tap still adds one. The first list stays single.
- 2.52.2 (Dec 29, Mick): each auto-assigned month is its own move. Auto-assign fills one month; after Move saves, `offerNext` asks about the next, and yes opens a fresh card. No keeps what was saved.
- 2.52.5 (Dec 29, Mick): covering is one category at a time, with no add button and the sources' sliders always showing. From the alert with several overspent, the card asks which one first. Source order unchanged; Mick wants to change it.
- 2.53.0 (Dec 29, Mick), replaces the money bar (`pour.js`, deleted): Cover is one card of every overspent category (`cover.js`, `coverplan.js`), each slider starting at its whole shortfall; sources are added with Move money's picker, start at $0, and can't add up to more than is being covered. A shortfall spanning months is paid oldest month first.
- 2.53.0 source order for Cover and Move money "from" (Mick): Ready to Assign, this month, then later months furthest first (no goal, savings, other; most available first). Categories with nothing to give are left out. A category is listed once; its card's month arrows reach later months.
- 2.53.0 (Mick): the picker has a live name search; the cards are compact (month arrows beside the amount, one-line switch).
- 2.54.4 (Dec 29, Mick): "Move money" is named "Move or assign money" on screen, in the Guide and the full app's sheet.
- 2.54.5 (Dec 29, Mick picked naming the month on the button): Auto-assign reads "Auto-assign February goals", lists the passed-over months as fully funded, and heads the added rows with the month.
