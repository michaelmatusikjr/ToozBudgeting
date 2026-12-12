-- Username and password sign-in, invite links, and the Spender budget role (server 2.4.0).
-- Fresh databases get all of this from schema.sql; this file is for the existing one.
-- Run by Actions > Deploy server with migration 0009_logins_spender.sql, after the restore point and schema.sql
-- (schema.sql creates the new logins table; the rest needs this file). Not safe to run twice: the first
-- ALTER fails if the column already exists, which stops a second run before it changes anything.
-- Tests run this file unmodified (worker-bank/test/migration-0009.test.mjs). Remove it once every database has run it.

ALTER TABLE invites ADD COLUMN kind TEXT;
ALTER TABLE invites ADD COLUMN name TEXT;
ALTER TABLE invites ADD COLUMN token_hash TEXT;
ALTER TABLE invites ADD COLUMN target_user TEXT;
ALTER TABLE records ADD COLUMN created_by TEXT;

CREATE TABLE IF NOT EXISTS logins (
  user_id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL,
  created_at INTEGER,
  updated_at INTEGER
);

-- SQLite can't change a CHECK constraint, so budget_access is copied into a table that also allows 'spender'.
-- Every row is copied; the count check below stops the file if any were lost.
CREATE TABLE budget_access_0009 (
  household_id TEXT NOT NULL,
  budget_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member', 'viewer', 'spender')),
  granted_by TEXT,
  granted_at INTEGER,
  PRIMARY KEY (household_id, budget_id, user_id)
);
INSERT INTO budget_access_0009 (household_id, budget_id, user_id, role, granted_by, granted_at)
  SELECT household_id, budget_id, user_id, role, granted_by, granted_at FROM budget_access;
CREATE TABLE _0009_guard (
  lost INTEGER NOT NULL,
  CONSTRAINT budget_access_copy_lost_rows_stop CHECK (lost = 0)
);
INSERT INTO _0009_guard (lost) SELECT (SELECT COUNT(*) FROM budget_access) - (SELECT COUNT(*) FROM budget_access_0009);
DROP TABLE _0009_guard;
DROP TABLE budget_access;
ALTER TABLE budget_access_0009 RENAME TO budget_access;
CREATE INDEX IF NOT EXISTS budget_access_user ON budget_access (household_id, user_id);
