-- v2.2.0: ToozBudgeting and Daily Tracker sign in separately. Daily Tracker has had its own Google sign-in on
-- its own Worker (daily-tracker-push) since its 1.23.1, so the shared household link (src/apps.js, Worker
-- 2.1.0–2.1.3) is removed. This drops the sealed Daily Tracker sign-in keys and the per-app preferences.
-- Run once, after the 2.2.0 Worker is deployed (2.1.x still reads these tables). Safe to run twice.
DROP TABLE IF EXISTS app_links;
DROP TABLE IF EXISTS app_prefs;
