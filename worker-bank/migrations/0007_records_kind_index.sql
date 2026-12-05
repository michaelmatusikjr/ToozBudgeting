-- v2.2.2: budget headers are looked up on every push, by kind. Without this index each lookup read every record
-- in the household (D1 bills rows read; the free tier allows 5 million a day).
-- Safe to run twice.
CREATE INDEX IF NOT EXISTS records_kind ON records (household_id, kind, deleted);
