CREATE TABLE IF NOT EXISTS company_portal_users (
  room_id TEXT NOT NULL,
  id TEXT NOT NULL,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (room_id, id),
  UNIQUE (room_id, email)
);
CREATE TABLE IF NOT EXISTS company_portal_sessions (
  token_hash TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (room_id, user_id) REFERENCES company_portal_users(room_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_company_portal_sessions_expiry ON company_portal_sessions(expires_at);
