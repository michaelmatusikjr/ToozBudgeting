# Change alerts and seen marks (2.68.0, server 2.12.0, Dec 30)

A budget owner is told what other people changed, and Activity marks what they haven't seen.

- **Switch:** per budget and per owner, off until turned on (Settings › Budgets, and the Guide's budget card). It covers the bubble and the counts in the budget lists. "New" marks in Activity show either way.
- **Marks:** table `activity_seen` (server), so they follow the owner across devices. `told_id`: the bubble was put away. `seen_id`: the entries were on screen. Both are activity ids and only move forward.
- **First look** at a budget counts everything so far as seen. Turning the switch on starts from that moment.
- **What counts:** entries by another person. Bank syncs don't.
- **Cost:** counts are read only for budgets with the switch on (D1 daily limits).
- **Code:** `worker-bank/src/seen.js`, `js/othersbubble.js`, `js/seen.js`, `js/others.js`; `GET`/`POST /activity/seen`.
