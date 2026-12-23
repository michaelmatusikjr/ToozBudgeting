# Settings layout

2026-12-21 (1.59.0): four tabs by topic (Mick chose option A from /settings-review).
- You: identity, Household, Sign out. Budgets: budget cards (visible ⋯ menu: Rename, Manage access, Activity), Create, Archived, Deleted, Payees, Activity history, Backup.
- Banks: Bank sync, Bank alerts. Device: Appearance, Install app / Allow notifications, About, Erase this device.
- Removed: Time zone row, "This budget" card, "Allowed: On" row. Server button is now "Advanced: server address".
- Old saved tab "data" falls back to You. Opening bank sync from elsewhere switches to Banks.
2026-12-23 (2.0.1): the app name people see is ToozBudgeting everywhere, including the Home Screen label, desktop sidebar and Guide tab (was "Tooz"). Internal names (`tooz-shell-*` cache, `tooz.` storage keys, `toozbudgeting-bank`) stay. An installed iPhone keeps the old label until the app is removed and added again.
2026-12-23 (2.0.2, server 2.9.1): renamed again, to ToozBudget (Mick's choice, passed on by the project). The repo, web address, `app: "ToozBudgeting"` in backup files, storage keys, cache, Worker and database names keep their old spelling.
