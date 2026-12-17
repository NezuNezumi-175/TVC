use axum::{
    Json,
    extract::{Path, Query, State},
    http::StatusCode,
};
use serde::Deserialize;

use crate::{
    database::persistence::{lock_room, persist_room, refresh_room},
    error::{ApiError, api_error},
    logging,
    models::hex_game::{
        game::GameView,
        protocol::{ClientMessage, handle_message},
        random::random_picker,
    },
    state::AppState,
};

#[derive(Deserialize)]
pub struct GameQuery {
    token: String,
}

#[derive(Deserialize)]
pub struct GameActionRequest {
    player_token: String,
    message: ClientMessage,
}

/// GET /api/rooms/{room_id}/game?token=...
/// 呼んだ人の陣営から見える状態だけを返す
pub async fn get_game(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Query(query): Query<GameQuery>,
) -> Result<Json<GameView>, ApiError> {
    let _room_lock = lock_room(&state, &room_id)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to lock room"))?;
    refresh_room(&state, &room_id, false)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;
    let rooms = state.rooms.lock().await;
    let room = rooms
        .get(&room_id)
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;
    let side = room
        .role_for_token(&query.token)
        .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Invalid player token"))?;
    let game = room
        .game
        .as_ref()
        .ok_or_else(|| api_error(StatusCode::CONFLICT, "Game has not started"))?;

    Ok(Json(game.view_for(side)))
}

/// POST /api/rooms/{room_id}/game/action
/// 配置・探知・フラッグ・確定など、すべての操作をここで受ける
pub async fn game_action(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<GameActionRequest>,
) -> Result<Json<GameView>, ApiError> {
    let _room_lock = lock_room(&state, &room_id)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to lock room"))?;
    refresh_room(&state, &room_id, false)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;
    let mut rooms = state.rooms.lock().await;
    let room = rooms
        .get_mut(&room_id)
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;
    let side = room
        .role_for_token(&request.player_token)
        .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Invalid player token"))?;
    // 失敗したときに途中まで変わらないよう、コピーに対して操作する
    let mut game = room
        .game
        .as_ref()
        .ok_or_else(|| api_error(StatusCode::CONFLICT, "Game has not started"))?
        .clone();

    let mut pick = random_picker();
    handle_message(&mut game, side, request.message, &mut pick)
        .map_err(|message| api_error(StatusCode::CONFLICT, &message))?;

    let view = game.view_for(side);
    room.game = Some(game);
    persist_room(&state.db, room).await.map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to save game state",
        )
    })?;
    // 駒やフラッグの位置は、ログにも残さない
    logging::event(
        "game.action",
        Some(&room_id),
        &format!("side={side:?} state_saved=true"),
    );
    room.notify();
    Ok(Json(view))
}