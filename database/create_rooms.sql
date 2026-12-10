CREATE TABLE rooms (
    room_id VARCHAR(6) PRIMARY KEY,
    host_token TEXT NOT NULL,
    guest_token TEXT,
    host_ready BOOLEAN NOT NULL DEFAULT FALSE,
    guest_ready BOOLEAN NOT NULL DEFAULT FALSE,
    started BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

/*テスト用
SELECT
    room_id,
    guest_token IS NOT NULL AS guest_joined,
    started
FROM rooms
*/