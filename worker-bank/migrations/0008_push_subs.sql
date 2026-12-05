-- v2.3.0: devices that get a notification for each new bank transaction (Web Push).
-- One row per push endpoint; id = "ps_" + first 16 bytes of SHA-256(endpoint), hex. Safe to run twice.
CREATE TABLE IF NOT EXISTS push_subs (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER,
  last_ok_at INTEGER,
  fails INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_subs_household ON push_subs (household_id);
CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs (user_id);
