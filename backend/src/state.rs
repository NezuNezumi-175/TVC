use std::{collections::HashMap, sync::Arc};

use sqlx::PgPool;
use tokio::sync::Mutex;

use crate::models::room::Room;

// ==========================================
// アプリケーション状態
// ==========================================

pub type AppState = Arc<AppStateInner>;

pub struct AppStateInner {
    // メモリ上の部屋情報
    pub rooms: Mutex<HashMap<String, Room>>,

    // PostgreSQL接続プール
    pub db: PgPool,
}
