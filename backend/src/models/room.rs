use serde::Serialize;
use tokio::sync::broadcast;

// ==========================================
// 部屋データ
// ==========================================

pub struct Room {
    pub room_id: String,

    pub host_token: String,
    pub guest_token: Option<String>,

    pub host_ready: bool,
    pub guest_ready: bool,

    pub started: bool,

    pub updates: broadcast::Sender<RoomView>,
}

// ==========================================
// 部屋情報
// ==========================================

#[derive(Clone, Serialize)]
pub struct RoomView {
    pub room_id: String,

    pub host_ready: bool,
    pub guest_ready: bool,

    pub guest_joined: bool,
    pub started: bool,
}

// ==========================================
// 部屋データ変換
// ==========================================

impl Room {
    pub fn to_view(&self) -> RoomView {
        RoomView {
            room_id: self.room_id.clone(),

            host_ready: self.host_ready,
            guest_ready: self.guest_ready,

            guest_joined: self.guest_token.is_some(),
            started: self.started,
        }
    }

    // ======================================
    // WebSocket通知
    // ======================================

    pub fn notify(&self) {
        let _ = self.updates.send(self.to_view());
    }
}
