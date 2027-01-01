# Change alerts and seen marks (2.68.0, server 2.12.0, Dec 30)

A budget owner is told what other people changed, and Activity marks what they haven't seen.

- **Switch:** per budget and per owner, off until turned on (the budget's own screen: tap it under Settings › Budgets, 2.82.0; and the Guide's budget card). It covers the bubble and the counts in the budget lists. "New" marks in Activity show either way.
- **Marks:** table `activity_seen` (server), so they follow the owner across devices. `told_id`: the bubble was put away. `seen_id`: the entries were on screen. Both are activity ids and only move forward.
- **First look** at a budget counts everything so far as seen. Turning the switch on starts from that moment.
- **What counts:** entries by another person. Bank syncs don't.
- **Cost:** counts are read only for budgets with the switch on (D1 daily limits).
- **Code:** `worker-bank/src/seen.js`, `js/othersbubble.js`, `js/seen.js`, `js/others.js`; `GET`/`POST /activity/seen`.

## A transaction's change history (2.69.0, Dec 30)

A "Change history" button on the Guide's transaction card, View details and the edit sheet opens `js/views/txHistory.js`: newest first, who did it, each field before → after. It reads the activity log (`GET /budgets/:id/activity?target=`), so only household Owners and the budget's Owner see the button, and nothing before the shared log is listed. No server change.

2.72.1: the button and sheet are called "History". Guide `.btn.ghost` has an outline in its own text color (the look's `--line` disappeared on dark cards), and `.gd-actions` buttons are equal size.
