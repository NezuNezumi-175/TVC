use serde::Serialize;
use tokio::sync::broadcast;

use crate::models::game::{Game, GamePublicView, PlayerRole};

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

    pub host_rematch_ready: bool,
    pub guest_rematch_ready: bool,

    pub game: Option<Game>,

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
    pub host_rematch_ready: bool,
    pub guest_rematch_ready: bool,
    pub game: Option<GamePublicView>,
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
            host_rematch_ready: self.host_rematch_ready,
            guest_rematch_ready: self.guest_rematch_ready,
            game: self.game.as_ref().map(Game::public_view),
        }
    }

    pub fn role_for_token(&self, token: &str) -> Option<PlayerRole> {
        if self.host_token == token {
            Some(PlayerRole::Attacker)
        } else if self.guest_token.as_deref() == Some(token) {
            Some(PlayerRole::Defender)
        } else {
            None
        }
    }

    // ======================================
    // WebSocket通知
    // ======================================

    pub fn notify(&self) {
        let _ = self.updates.send(self.to_view());
    }
}
