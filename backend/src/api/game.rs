use axum::{
    Json,
    extract::{Path, Query, State},
    http::StatusCode,
};
use serde::Deserialize;

use crate::{
    error::{ApiError, api_error},
    models::game::{GameAction, GameView},
    state::AppState,
};

#[derive(Deserialize)]
pub struct GameQuery {
    token: String,
}

#[derive(Deserialize)]
pub struct ChoosePositionRequest {
    player_token: String,
    position_id: String,
}

#[derive(Deserialize)]
pub struct SubmitTurnRequest {
    player_token: String,
    actions: Vec<GameAction>,
}

pub async fn get_game(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Query(query): Query<GameQuery>,
) -> Result<Json<GameView>, ApiError> {
    let rooms = state.rooms.lock().await;
    let room = rooms
        .get(&room_id)
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;
    let role = room
        .role_for_token(&query.token)
        .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Invalid player token"))?;
    let game = room
        .game
        .as_ref()
        .ok_or_else(|| api_error(StatusCode::CONFLICT, "Game has not started"))?;

    Ok(Json(game.view_for(role)))
}

pub async fn choose_position(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<ChoosePositionRequest>,
) -> Result<Json<GameView>, ApiError> {
    let mut rooms = state.rooms.lock().await;
    let room = rooms
        .get_mut(&room_id)
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;
    let role = room
        .role_for_token(&request.player_token)
        .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Invalid player token"))?;
    let game = room
        .game
        .as_mut()
        .ok_or_else(|| api_error(StatusCode::CONFLICT, "Game has not started"))?;
    game.choose_start(role, &request.position_id)
        .map_err(|message| api_error(StatusCode::CONFLICT, &message))?;
    let view = game.view_for(role);
    room.notify();
    Ok(Json(view))
}

pub async fn submit_turn(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<SubmitTurnRequest>,
) -> Result<Json<GameView>, ApiError> {
    let mut rooms = state.rooms.lock().await;
    let room = rooms
        .get_mut(&room_id)
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;
    let role = room
        .role_for_token(&request.player_token)
        .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Invalid player token"))?;
    let mut game = room
        .game
        .as_ref()
        .ok_or_else(|| api_error(StatusCode::CONFLICT, "Game has not started"))?
        .clone();
    game.submit_turn(role, &request.actions)
        .map_err(|message| api_error(StatusCode::CONFLICT, &message))?;
    let view = game.view_for(role);
    room.game = Some(game);
    room.notify();
    Ok(Json(view))
}
