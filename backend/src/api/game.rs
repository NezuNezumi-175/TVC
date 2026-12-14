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

#[derive(Deserialize)]
pub struct PreviewTurnRequest {
    player_token: String,
    actions: Vec<GameAction>,
}

pub async fn preview_turn(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<PreviewTurnRequest>,
) -> Result<Json<crate::models::game::GamePublicView>, ApiError> {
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
    let role = room
        .role_for_token(&request.player_token)
        .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Invalid player token"))?;
    let game = room
        .game
        .as_ref()
        .ok_or_else(|| api_error(StatusCode::CONFLICT, "Game has not started"))?;
    game.preview_turn(role, &request.actions)
        .map(Json)
        .map_err(|message| api_error(StatusCode::CONFLICT, &message))
}

#[derive(Deserialize)]
pub struct RedrawCardRequest {
    player_token: String,
    card_id: u32,
}

pub async fn redraw_card(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<RedrawCardRequest>,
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
    let role = room
        .role_for_token(&request.player_token)
        .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Invalid player token"))?;
    let game = room
        .game
        .as_mut()
        .ok_or_else(|| api_error(StatusCode::CONFLICT, "Game has not started"))?;
    game.redraw_card(role, request.card_id)
        .map_err(|message| api_error(StatusCode::CONFLICT, &message))?;
    let view = game.view_for(role);
    persist_room(&state.db, room).await.map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to save game state",
        )
    })?;
    logging::event(
        "game.card_redrawn",
        Some(&room_id),
        &format!("role={role:?} state_saved=true"),
    );
    room.notify();
    Ok(Json(view))
}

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
    persist_room(&state.db, room).await.map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to save game state",
        )
    })?;
    logging::event(
        "game.position_chosen",
        Some(&room_id),
        &format!(
            "role={role:?} position={:?} state_saved=true",
            request.position_id
        ),
    );
    room.notify();
    Ok(Json(view))
}

pub async fn submit_turn(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<SubmitTurnRequest>,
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
    persist_room(&state.db, room).await.map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to save game state",
        )
    })?;
    logging::event(
        "game.turn_submitted",
        Some(&room_id),
        &format!(
            "role={role:?} action_count={} state_saved=true",
            request.actions.len()
        ),
    );
    room.notify();
    Ok(Json(view))
}

#[derive(Deserialize)]
pub struct AdvanceResolutionRequest {
    player_token: String,
}

/// The attacker client drives the shared, ordered resolution animation.
pub async fn advance_resolution(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<AdvanceResolutionRequest>,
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
    let role = room
        .role_for_token(&request.player_token)
        .ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "Invalid player token"))?;
    if role != crate::models::game::PlayerRole::Attacker {
        return Err(api_error(
            StatusCode::FORBIDDEN,
            "Only the attacker client advances resolution",
        ));
    }
    let game = room
        .game
        .as_mut()
        .ok_or_else(|| api_error(StatusCode::CONFLICT, "Game has not started"))?;
    game.advance_resolution()
        .map_err(|message| api_error(StatusCode::CONFLICT, &message))?;
    let view = game.view_for(role);
    persist_room(&state.db, room).await.map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to save game state",
        )
    })?;
    logging::event(
        "game.resolution_advanced",
        Some(&room_id),
        &format!(
            "role={role:?} round={} step={:?} winner={:?} state_saved=true",
            view.public.round, view.public.resolution_step, view.public.winner
        ),
    );
    room.notify();
    Ok(Json(view))
}
