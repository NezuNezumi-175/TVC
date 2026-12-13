mod api;
mod database;
mod error;
mod models;
mod state;
mod websocket;

use std::{collections::HashMap, net::SocketAddr, sync::Arc};

use axum::{
    Router,
    routing::{get, post},
};

use tokio::sync::Mutex;
use tower_http::cors::CorsLayer;

use api::{
    game::{advance_resolution, choose_position, get_game, preview_turn, redraw_card, submit_turn},
    rooms::{
        create_room, get_room, join_room, leave_room, set_ready, set_rematch_ready, start_game,
    },
};

use database::connection::create_pool;

use models::room::Room;
use state::{AppState, AppStateInner};

use websocket::room_websocket;

// ==========================================
// サーバー起動
// ==========================================

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // 環境変数読み込み
    dotenvy::dotenv().ok();

    println!("Loading environment variables...");

    // PostgreSQL接続
    let db_pool = create_pool().await?;

    // アプリケーション状態
    let state: AppState = Arc::new(AppStateInner {
        rooms: Mutex::new(HashMap::<String, Room>::new()),
        db: db_pool,
    });

    // ルーティング設定
    let app = Router::new()
        .route(
            "/",
            get(|| async { "Cracker vs Company Server is Running!" }),
        )
        .route("/api/rooms", post(create_room))
        .route("/api/rooms/{room_id}", get(get_room))
        .route("/api/rooms/{room_id}/join", post(join_room))
        .route("/api/rooms/{room_id}/ready", post(set_ready))
        .route("/api/rooms/{room_id}/start", post(start_game))
        .route("/api/rooms/{room_id}/rematch", post(set_rematch_ready))
        .route("/api/rooms/{room_id}/leave", post(leave_room))
        .route("/api/rooms/{room_id}/game", get(get_game))
        .route("/api/rooms/{room_id}/game/position", post(choose_position))
        .route("/api/rooms/{room_id}/game/turn", post(submit_turn))
        .route("/api/rooms/{room_id}/game/preview", post(preview_turn))
        .route("/api/rooms/{room_id}/game/redraw", post(redraw_card))
        .route(
            "/api/rooms/{room_id}/game/resolve",
            post(advance_resolution),
        )
        .route("/api/rooms/{room_id}/ws", get(room_websocket))
        .with_state(state)
        .layer(CorsLayer::permissive());

    // サーバー起動
    let addr = SocketAddr::from(([127, 0, 0, 1], 3000));

    let listener = tokio::net::TcpListener::bind(addr).await?;

    println!("================================");
    println!("Cracker vs Company Server");
    println!("PostgreSQL Connected");
    println!("WebSocket Enabled");
    println!("http://127.0.0.1:3000");
    println!("================================");

    axum::serve(listener, app).await?;

    Ok(())
}
