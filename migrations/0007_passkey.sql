CREATE TABLE IF NOT EXISTS passkey (
  id TEXT PRIMARY KEY,
  name TEXT,
  public_key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL,
  counter INTEGER NOT NULL,
  device_type TEXT NOT NULL,
  backed_up INTEGER NOT NULL,
  transports TEXT,
  created_at INTEGER,
  aaguid TEXT
);
CREATE INDEX IF NOT EXISTS idx_passkey_user_id ON passkey (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_passkey_credential_id ON passkey (credential_id);
