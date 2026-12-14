use axum::{
    extract::{
        Path, Query, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::StatusCode,
    response::{IntoResponse, Response},
};

use futures_util::{SinkExt, StreamExt};

use serde::Deserialize;

use tokio::sync::broadcast;

use crate::{
    database::persistence::{lock_room, refresh_room},
    error::{ApiError, api_error},
    models::room::RoomView,
    state::AppState,
};

// ==========================================
// WebSocket接続パラメータ
// ==========================================

#[derive(Deserialize)]
pub struct WsQuery {
    token: String,
}

// ==========================================
// WebSocket接続
// GET /api/rooms/{room_id}/ws?token=...
// ==========================================

pub async fn room_websocket(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Query(query): Query<WsQuery>,
) -> Result<Response, ApiError> {
    let _room_lock = lock_room(&state, &room_id)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to lock room"))?;
    refresh_room(&state, &room_id, false)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;
    let (initial_view, receiver) = {
        let rooms = state.rooms.lock().await;

        let room = rooms
            .get(&room_id)
            .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;

        let valid_player = room.host_token == query.token
            || room.guest_token.as_deref() == Some(query.token.as_str());

        if !valid_player {
            return Err(api_error(StatusCode::UNAUTHORIZED, "Invalid player token"));
        }

        (room.to_view(), room.updates.subscribe())
    };

    Ok(ws
        .on_upgrade(move |socket| handle_socket(socket, receiver, initial_view))
        .into_response())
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

    if sender
        .send(Message::Text(initial_message.into()))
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
