CREATE TABLE IF NOT EXISTS rooms (
  room_id TEXT PRIMARY KEY,
  host_token TEXT NOT NULL,
  guest_token TEXT,
  host_ready INTEGER NOT NULL DEFAULT 0,
  guest_ready INTEGER NOT NULL DEFAULT 0,
  started INTEGER NOT NULL DEFAULT 0,
  host_rematch_ready INTEGER NOT NULL DEFAULT 0,
  guest_rematch_ready INTEGER NOT NULL DEFAULT 0,
  game_state TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
