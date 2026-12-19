ALTER TABLE company_accounts ADD COLUMN password_hash TEXT;
ALTER TABLE company_accounts ADD COLUMN failed_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE company_accounts ADD COLUMN locked_until INTEGER;
ALTER TABLE company_accounts ADD COLUMN mfa_demo_code TEXT;

CREATE TABLE IF NOT EXISTS company_employee_sessions (
  room_id TEXT NOT NULL,
  session_hash TEXT NOT NULL,
  user_id TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  PRIMARY KEY (room_id, session_hash),
  FOREIGN KEY (room_id, user_id) REFERENCES company_users(room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_employee_sessions_expiry
  ON company_employee_sessions(room_id, expires_at);

CREATE TABLE IF NOT EXISTS company_auth_events (
  room_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  user_id TEXT,
  username TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_company_auth_events_room_time
  ON company_auth_events(room_id, occurred_at DESC);
