-- Per-member "last opened this list" time (ms, same as created_at). Drives the "N new" badges.
ALTER TABLE list_member ADD COLUMN last_seen_at INTEGER;
-- Existing members start as caught up, so the deploy does not show a wall of badges.
UPDATE list_member SET last_seen_at = CAST(strftime('%s','now') AS INTEGER) * 1000;
