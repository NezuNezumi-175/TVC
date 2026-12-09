
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path,
        Query,
        State,
    },
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
    Json,
    Router,
};

use futures_util::{SinkExt, StreamExt};

use serde::{Deserialize, Serialize};

use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::Arc,
};

use tokio::sync::{broadcast, Mutex};

use tower_http::cors::CorsLayer;

use uuid::Uuid;

// ==========================================
// アプリケーション状態
// ==========================================

type AppState = Arc<Mutex<HashMap<String, Room>>>;

// ==========================================
// 部屋データ
// ==========================================

struct Room {
    room_id: String,

    host_token: String,
    guest_token: Option<String>,

    host_ready: bool,
    guest_ready: bool,

    started: bool,

    updates: broadcast::Sender<RoomView>,
}

// ==========================================
// 部屋情報
// ==========================================

#[derive(Clone, Serialize)]
struct RoomView {
    room_id: String,

    host_ready: bool,
    guest_ready: bool,

    guest_joined: bool,
    started: bool,
}

impl Room {
    fn to_view(&self) -> RoomView {
        RoomView {
            room_id: self.room_id.clone(),
            host_ready: self.host_ready,
            guest_ready: self.guest_ready,
            guest_joined: self.guest_token.is_some(),
            started: self.started,
        }
    }

    fn notify(&self) {
        let _ = self.updates.send(self.to_view());
    }
}

// ==========================================
// APIレスポンス
// ==========================================

#[derive(Serialize)]
struct CreateRoomResponse {
    room_id: String,
    player_token: String,
    role: String,
    room: RoomView,
}

#[derive(Serialize)]
struct JoinRoomResponse {
    room_id: String,
    player_token: String,
    role: String,
    room: RoomView,
}

#[derive(Serialize)]
struct ErrorResponse {
    error: String,
}

#[derive(Deserialize)]
struct ReadyRequest {
    player_token: String,
    ready: bool,
}

#[derive(Deserialize)]
struct StartRequest {
    player_token: String,
}

#[derive(Deserialize)]
struct WsQuery {
    token: String,
}

// ==========================================
// エラー処理
// ==========================================

fn api_error(
    status: StatusCode,
    message: &str,
) -> (StatusCode, Json<ErrorResponse>) {
    (
        status,
        Json(ErrorResponse {
            error: message.to_string(),
        }),
    )
}

// ==========================================
// 部屋作成 API
// POST /api/rooms
// ==========================================

async fn create_room(
    State(state): State<AppState>,
) -> Json<CreateRoomResponse> {
    let mut rooms = state.lock().await;

    let room_id = loop {
        let id = Uuid::new_v4()
            .simple()
            .to_string()[..6]
            .to_uppercase();

        if !rooms.contains_key(&id) {
            break id;
        }
    };

    let player_token = Uuid::new_v4().to_string();

    let (updates, _) = broadcast::channel(32);

    let room = Room {
        room_id: room_id.clone(),

        host_token: player_token.clone(),
        guest_token: None,

        host_ready: false,
        guest_ready: false,

        started: false,

        updates,
    };

    let view = room.to_view();

    rooms.insert(room_id.clone(), room);

    Json(CreateRoomResponse {
        room_id,
        player_token,
        role: "host".to_string(),
        room: view,
    })
}

// ==========================================
// 部屋情報取得 API
// GET /api/rooms/{room_id}
// ==========================================

async fn get_room(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
) -> Result<Json<RoomView>, (StatusCode, Json<ErrorResponse>)> {
    let rooms = state.lock().await;

    let room = rooms.get(&room_id)
        .ok_or_else(|| {
            api_error(StatusCode::NOT_FOUND, "Room not found")
        })?;

    Ok(Json(room.to_view()))
}

// ==========================================
// 部屋参加 API
// POST /api/rooms/{room_id}/join
// ==========================================

async fn join_room(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
) -> Result<Json<JoinRoomResponse>, (StatusCode, Json<ErrorResponse>)> {
    let mut rooms = state.lock().await;

    let room = rooms.get_mut(&room_id)
        .ok_or_else(|| {
            api_error(StatusCode::NOT_FOUND, "Room not found")
        })?;

    if room.started {
        return Err(api_error(
            StatusCode::CONFLICT,
            "Game has already started",
        ));
    }

    if room.guest_token.is_some() {
        return Err(api_error(
            StatusCode::CONFLICT,
            "Room is full",
        ));
    }

    let player_token = Uuid::new_v4().to_string();

    room.guest_token = Some(player_token.clone());

    let view = room.to_view();

    room.notify();

    Ok(Json(JoinRoomResponse {
        room_id,
        player_token,
        role: "guest".to_string(),
        room: view,
    }))
}

// ==========================================
// 準備状態変更 API
// POST /api/rooms/{room_id}/ready
// ==========================================

async fn set_ready(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<ReadyRequest>,
) -> Result<Json<RoomView>, (StatusCode, Json<ErrorResponse>)> {
    let mut rooms = state.lock().await;

    let room = rooms.get_mut(&room_id)
        .ok_or_else(|| {
            api_error(StatusCode::NOT_FOUND, "Room not found")
        })?;

    if room.started {
        return Err(api_error(
            StatusCode::CONFLICT,
            "Game has already started",
        ));
    }

    if room.host_token == request.player_token {
        room.host_ready = request.ready;
    } else if room.guest_token.as_deref()
        == Some(request.player_token.as_str())
    {
        room.guest_ready = request.ready;
    } else {
        return Err(api_error(
            StatusCode::UNAUTHORIZED,
            "Invalid player token",
        ));
    }

    let view = room.to_view();

    room.notify();

    Ok(Json(view))
}

// ==========================================
// ゲーム開始 API
// POST /api/rooms/{room_id}/start
// ==========================================

async fn start_game(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<StartRequest>,
) -> Result<Json<RoomView>, (StatusCode, Json<ErrorResponse>)> {
    let mut rooms = state.lock().await;

    let room = rooms.get_mut(&room_id)
        .ok_or_else(|| {
            api_error(StatusCode::NOT_FOUND, "Room not found")
        })?;

    if room.host_token != request.player_token {
        return Err(api_error(
            StatusCode::FORBIDDEN,
            "Only the host can start the game",
        ));
    }

    if room.guest_token.is_none() {
        return Err(api_error(
            StatusCode::CONFLICT,
            "Waiting for opponent",
        ));
    }

    if !room.host_ready || !room.guest_ready {
        return Err(api_error(
            StatusCode::CONFLICT,
            "Both players must be ready",
        ));
    }

    if room.started {
        return Err(api_error(
            StatusCode::CONFLICT,
            "Game has already started",
        ));
    }

    room.started = true;

    let view = room.to_view();

    room.notify();

    Ok(Json(view))
}

// ==========================================
// WebSocket接続
// GET /api/rooms/{room_id}/ws?token=...
// ==========================================

async fn room_websocket(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Query(query): Query<WsQuery>,
) -> Result<Response, (StatusCode, Json<ErrorResponse>)> {

    let (initial_view, receiver) = {
        let rooms = state.lock().await;

        let room = rooms.get(&room_id)
            .ok_or_else(|| {
                api_error(StatusCode::NOT_FOUND, "Room not found")
            })?;

        let valid_player =
            room.host_token == query.token ||
            room.guest_token.as_deref() == Some(query.token.as_str());

        if !valid_player {
            return Err(api_error(
                StatusCode::UNAUTHORIZED,
                "Invalid player token",
            ));
        }

        (
            room.to_view(),
            room.updates.subscribe(),
        )
    };

    Ok(
        ws.on_upgrade(move |socket| {
            handle_socket(socket, receiver, initial_view)
        })
        .into_response()
    )
}

// ==========================================
// WebSocket通信処理
// ==========================================

async fn handle_socket(
    socket: WebSocket,
    mut receiver: broadcast::Receiver<RoomView>,
    initial_view: RoomView,
) {
    let (mut sender, mut incoming) = socket.split();

    // 接続直後に現在の部屋情報を送信
    let initial_message = match serde_json::to_string(&initial_view) {
        Ok(message) => message,
        Err(_) => return,
    };

    if sender.send(Message::Text(initial_message.into()))
        .await
        .is_err()
    {
        return;
    }

    loop {
        tokio::select! {
            // サーバーからの更新通知
            result = receiver.recv() => {
                match result {
                    Ok(room) => {
                        let message = match serde_json::to_string(&room) {
                            Ok(message) => message,
                            Err(_) => break,
                        };

                        if sender.send(
                            Message::Text(message.into())
                        ).await.is_err() {
                            break;
                        }
                    }

                    Err(broadcast::error::RecvError::Lagged(_)) => {
                        // 受信が遅れた場合は次の更新を待つ
                        continue;
                    }

                    Err(broadcast::error::RecvError::Closed) => {
                        break;
                    }
                }
            }

            // クライアントからのメッセージ・切断を監視
            message = incoming.next() => {
                match message {
                    Some(Ok(Message::Close(_))) | None => {
                        break;
                    }

                    Some(Err(_)) => {
                        break;
                    }

                    _ => {}
                }
            }
        }
    }
}

// ==========================================
// サーバー起動
// ==========================================

#[tokio::main]
async fn main() {
    let state: AppState = Arc::new(
        Mutex::new(HashMap::new())
    );

    let app = Router::new()
        .route("/", get(|| async {
            "Cracker vs Company Server is Running!"
        }))
        .route("/api/rooms", post(create_room))
        .route("/api/rooms/{room_id}", get(get_room))
        .route("/api/rooms/{room_id}/join", post(join_room))
        .route("/api/rooms/{room_id}/ready", post(set_ready))
        .route("/api/rooms/{room_id}/start", post(start_game))
        .route("/api/rooms/{room_id}/ws", get(room_websocket))
        .with_state(state)
        .layer(CorsLayer::permissive());

    let addr = SocketAddr::from(([127, 0, 0, 1], 3000));

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .unwrap();

    println!("================================");
    println!("Cracker vs Company Server");
    println!("WebSocket Enabled");
    println!("http://127.0.0.1:3000");
    println!("================================");

    axum::serve(listener, app)
        .await
        .unwrap();
}
