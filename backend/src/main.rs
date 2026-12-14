mod api;
mod database;
mod error;
mod logging;
mod models;
mod state;
mod websocket;

use std::{collections::HashMap, net::SocketAddr, sync::Arc};

use axum::{
    Router,
    body::Body,
    http::Request,
    middleware::{self, Next},
    response::Response,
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
use database::persistence::{listen_room_updates, restore_rooms};

use models::room::Room;
use state::{AppState, AppStateInner};

use websocket::room_websocket;

async fn log_http_request(request: Request<Body>, next: Next) -> Response {
    let method = request.method().to_string();
    // Log only the path; query strings may contain player credentials.
    let path = request.uri().path().to_string();
    let started_at = std::time::Instant::now();
    let response = next.run(request).await;
    let status = response.status().as_u16();
    if method != "GET" || status >= 400 || status == 101 {
        println!(
            "[http] method={method} path={path:?} status={status} duration_ms={}",
            started_at.elapsed().as_millis()
        );
    }
    response
}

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
        room_action_slots: Arc::new(tokio::sync::Semaphore::new(4)),
    });
    let restored_rooms = restore_rooms(&state).await?;
    println!("Restored {restored_rooms} rooms from PostgreSQL");
    let listener_state = state.clone();
    let (listener_ready, ready_to_serve) = tokio::sync::oneshot::channel();
    tokio::spawn(async move {
        if let Err(error) = listen_room_updates(listener_state, listener_ready).await {
            eprintln!("Room update listener stopped: {error}");
        }
    });
    ready_to_serve
        .await
        .map_err(|_| "Room update listener failed to initialize")?;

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
        .layer(CorsLayer::permissive())
        .layer(middleware::from_fn(log_http_request));

    // サーバー起動
    let port = std::env::var("PORT")
        .unwrap_or_else(|_| "3000".to_string())
        .parse::<u16>()?;
    let addr = SocketAddr::from(([0, 0, 0, 0], port));

    let listener = tokio::net::TcpListener::bind(addr).await?;

    println!("================================");
    println!("Cracker vs Company Server");
    println!("PostgreSQL Connected");
    println!("WebSocket Enabled");
    println!("Listening on 0.0.0.0:{port}");
    println!("================================");

    axum::serve(listener, app).await?;

    Ok(())
}
