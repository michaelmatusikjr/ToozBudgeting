# Guide: assigning and moving money

Earlier notes on this are in `docs/guided.md`.

- 2.51.0 (Dec 29, Mickey): Move money covers goal funding, so "Fund the goal", "Fund a later month" and "Fund my goals" are gone; Cover it still uses the money bar (`pour.js`). With Ready to Assign as "from", Auto-assign goals adds a month's unmet goals prefilled in the saved order (drag to change), savings goals at $0, then offers the next month while money is left (`autoRows`, `nextAuto` in `moveplan.js`). It takes only from Ready to Assign; the old Fund my goals also pulled from later months.
- 2.51.0: the added-category list takes several at once ("Select several" or a long press); a plain tap still adds one. The first list stays single.
- 2.52.2 (Dec 29, Mick): each auto-assigned month is its own move. Auto-assign fills one month; after Move saves, `offerNext` asks about the next, and yes opens a fresh card. No keeps what was saved.
- 2.52.5 (Dec 29, Mick): covering is one category at a time, with no add button and the sources' sliders always showing. From the alert with several overspent, the card asks which one first. Source order unchanged; Mick wants to change it.
