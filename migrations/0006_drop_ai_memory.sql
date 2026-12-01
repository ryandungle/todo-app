-- Removes the AI list generator memory tables added in 0005.
DROP INDEX IF EXISTS idx_ai_generation_user_created;
DROP TABLE IF EXISTS ai_generation;
DROP TABLE IF EXISTS ai_profile;
