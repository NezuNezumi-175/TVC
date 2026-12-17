use serde::Serialize;
use tokio::sync::broadcast;

use crate::models::hex_game::{
    game::{Game, GameSummary},
    pieces::kind::Side,
};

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
    pub game: Option<GameSummary>,
}

// ==========================================
// 部屋データ変換
// ==========================================

impl Room {
    pub fn replace_snapshot(&mut self, snapshot: Self) {
        self.room_id = snapshot.room_id;
        self.host_token = snapshot.host_token;
        self.guest_token = snapshot.guest_token;
        self.host_ready = snapshot.host_ready;
        self.guest_ready = snapshot.guest_ready;
        self.started = snapshot.started;
        self.host_rematch_ready = snapshot.host_rematch_ready;
        self.guest_rematch_ready = snapshot.guest_rematch_ready;
        self.game = snapshot.game;
        // Keep this instance's sender so its already connected WebSockets
        // continue receiving updates after a database refresh.
    }

    pub fn restore(
        room_id: String,
        host_token: String,
        guest_token: Option<String>,
        host_ready: bool,
        guest_ready: bool,
        started: bool,
        host_rematch_ready: bool,
        guest_rematch_ready: bool,
        game: Option<Game>,
    ) -> Self {
        let (updates, _) = broadcast::channel(32);
        Self {
            room_id,
            host_token,
            guest_token,
            host_ready,
            guest_ready,
            started,
            host_rematch_ready,
            guest_rematch_ready,
            game,
            updates,
        }
    }

    pub fn to_view(&self) -> RoomView {
        RoomView {
            room_id: self.room_id.clone(),

            host_ready: self.host_ready,
            guest_ready: self.guest_ready,

            guest_joined: self.guest_token.is_some(),
            started: self.started,
            host_rematch_ready: self.host_rematch_ready,
            guest_rematch_ready: self.guest_rematch_ready,
            game: self.game.as_ref().map(Game::summary),
        }
    }

    pub fn role_for_token(&self, token: &str) -> Option<Side> {
        if self.host_token == token {
            Some(Side::Attacker)
        } else if self.guest_token.as_deref() == Some(token) {
            Some(Side::Defender)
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
