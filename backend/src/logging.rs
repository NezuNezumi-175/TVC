use std::time::{SystemTime, UNIX_EPOCH};

/// Print a compact event record without including player tokens or game hands.
pub fn event(name: &str, room_id: Option<&str>, details: &str) {
    let timestamp_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |duration| duration.as_millis());
    println!("[event] ts_unix_ms={timestamp_ms} name={name} room_id={room_id:?} {details}");
}
