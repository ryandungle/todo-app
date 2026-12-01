-- Habits memory for the AI list generator. Every generation is recorded, then finalized with what
-- the user kept, removed, added and renamed. A small per-user profile of learned rules sits beside it.
-- The JSON columns hold TEXT: proposed, kept, removed, added and applied are string arrays,
-- renamed is an array of from/to pairs, and rules is an array of kind/topic/text/evidence objects.
CREATE TABLE IF NOT EXISTS ai_generation (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  proposed TEXT NOT NULL,
  kept TEXT NOT NULL DEFAULT '[]',
  removed TEXT NOT NULL DEFAULT '[]',
  added TEXT NOT NULL DEFAULT '[]',
  renamed TEXT NOT NULL DEFAULT '[]',
  applied TEXT NOT NULL DEFAULT '[]',
  proposed_count INTEGER NOT NULL,
  edit_count INTEGER NOT NULL DEFAULT 0,
  list_id TEXT REFERENCES list(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  finalized_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ai_generation_user_created ON ai_generation (user_id, created_at);

CREATE TABLE IF NOT EXISTS ai_profile (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  rules TEXT NOT NULL DEFAULT '[]',
  instructions TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
