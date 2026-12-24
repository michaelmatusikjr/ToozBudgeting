# Settings layout

2026-12-21 (1.59.0): four tabs by topic (Mick chose option A from /settings-review).
- You: identity, Household, Sign out. Budgets: budget cards (visible ⋯ menu: Rename, Manage access, Activity), Create, Archived, Deleted, Payees, Activity history, Backup.
- Banks: Bank sync, Bank alerts. Device: Appearance, Install app / Allow notifications, About, Erase this device.
- Removed: Time zone row, "This budget" card, "Allowed: On" row. Server button is now "Advanced: server address".
- Old saved tab "data" falls back to You. Opening bank sync from elsewhere switches to Banks.
2026-12-23 (2.0.1): the app name people see is ToozBudgeting everywhere, including the Home Screen label, desktop sidebar and Guide tab (was "Tooz"). Internal names (`tooz-shell-*` cache, `tooz.` storage keys, `toozbudgeting-bank`) stay. An installed iPhone keeps the old label until the app is removed and added again.
2026-12-23 (2.0.2, server 2.9.1): renamed again, to ToozBudget (Mick's choice, passed on by the project). The repo, web address, `app: "ToozBudgeting"` in backup files, storage keys, cache, Worker and database names keep their old spelling.
2026-12-23 (2.5.0, server 2.10.0): fifth tab, Alerts (Mick picked it over one master switch or an interruption level): this phone's switch, Bank syncs and Household requests (per person, `bank`/`asks` in /push/prefs), Pause (silences both) and Bank syncs for (budgets). It replaces Banks › Bank alerts and Device › Allow notifications. The Guide's Alerts card shows the same controls. The 9 AM local reminders have no switch of their own.

## Activity log wording

- **2.11.1 (Dec 23, server 2.11.1).** `js/activitytext.js` writes each entry from the saved before/after (names, from → to), so older entries read clearly too. `js/activitydiff.js` lists the fields it shows: **a new saved field needs a line there, or a change to it reads as nothing and is hidden.** The server keeps other items changed in the same save in `_also`; older multi-item entries only have one item’s detail.
- 2.32.2 (Dec 24, Mickey): pop-ups and the changed-amount bubble take their colors from the theme variables (`.toast` in `css/1-base.css`, `.chg` in `css/motion.css`); Guide looks override them in `css/guide-looks.css`.
