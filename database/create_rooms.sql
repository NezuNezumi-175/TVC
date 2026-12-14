CREATE TABLE IF NOT EXISTS rooms (
    room_id VARCHAR(6) PRIMARY KEY,
    host_token TEXT NOT NULL,
    guest_token TEXT,
    host_ready BOOLEAN NOT NULL DEFAULT FALSE,
    guest_ready BOOLEAN NOT NULL DEFAULT FALSE,
    started BOOLEAN NOT NULL DEFAULT FALSE,
    host_rematch_ready BOOLEAN NOT NULL DEFAULT FALSE,
    guest_rematch_ready BOOLEAN NOT NULL DEFAULT FALSE,
    game_state JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Existing installations: apply these idempotent changes before deploying the backend.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS host_rematch_ready BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS guest_rematch_ready BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS game_state JSONB;

-- Old live games were memory-only and cannot be reconstructed. Return those
-- legacy rooms to the lobby so they can be started again after deployment.
UPDATE rooms
SET started = FALSE, host_ready = FALSE, guest_ready = FALSE
WHERE started = TRUE AND game_state IS NULL;

/*テスト用
SELECT
    room_id,
    guest_token IS NOT NULL AS guest_joined,
    started
FROM rooms
*/
