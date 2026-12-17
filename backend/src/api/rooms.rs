use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
};

use serde::{Deserialize, Serialize};

use tokio::sync::broadcast;

use uuid::Uuid;

use crate::{
    database::persistence::{lock_room, persist_room, refresh_room},
    error::{ApiError, api_error},
    logging,
    models::{
        hex_game::{game::Game, pieces::kind::Side},
        room::{Room, RoomView},
    },
    state::AppState,
};
// ==========================================
// APIレスポンス
// ==========================================

#[derive(Serialize)]
pub struct CreateRoomResponse {
    room_id: String,
    player_token: String,
    role: String,
    room: RoomView,
}

#[derive(Serialize)]
pub struct JoinRoomResponse {
    room_id: String,
    player_token: String,
    role: String,
    room: RoomView,
}

#[derive(Deserialize)]
pub struct ReadyRequest {
    player_token: String,
    ready: bool,
}

#[derive(Deserialize)]
pub struct StartRequest {
    player_token: String,
}

#[derive(Deserialize)]
pub struct LeaveRequest {
    player_token: String,
}

#[derive(Serialize)]
pub struct LeaveResponse {
    deleted: bool,
}

pub async fn leave_room(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<LeaveRequest>,
) -> Result<Json<LeaveResponse>, ApiError> {
    let _room_lock = lock_room(&state, &room_id)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to lock room"))?;
    refresh_room(&state, &room_id, false)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;
    let mut rooms = state.rooms.lock().await;
    let room = rooms
        .get(&room_id)
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;

    if room.role_for_token(&request.player_token).is_none() {
        return Err(api_error(StatusCode::UNAUTHORIZED, "Invalid player token"));
    }

    let result = sqlx::query("DELETE FROM rooms WHERE room_id = $1")
        .bind(&room_id)
        .execute(&state.db)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to delete room"))?;

    if result.rows_affected() == 0 {
        return Err(api_error(StatusCode::NOT_FOUND, "Room not found"));
    }
    sqlx::query("SELECT pg_notify('room_updates', $1)")
        .bind(&room_id)
        .execute(&state.db)
        .await
        .map_err(|_| {
            api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Failed to publish room update",
            )
        })?;

    rooms.remove(&room_id);
    logging::event("room.left", Some(&room_id), "status=deleted");
    Ok(Json(LeaveResponse { deleted: true }))
}

// ==========================================
// 部屋作成 API
// POST /api/rooms
// ==========================================

pub async fn create_room(
    State(state): State<AppState>,
) -> Result<Json<CreateRoomResponse>, ApiError> {
    // 部屋IDを生成
    let room_id = loop {
        let id = Uuid::new_v4().simple().to_string()[..6].to_uppercase();

        let rooms = state.rooms.lock().await;

        if !rooms.contains_key(&id) {
            break id;
        }
    };

    // ホスト用トークンを生成
    let player_token = Uuid::new_v4().to_string();

    // ======================================
    // PostgreSQLに部屋情報を保存
    // ======================================

    sqlx::query(
        r#"
        INSERT INTO rooms (
            room_id,
            host_token,
            guest_token,
            host_ready,
            guest_ready,
            started
        )
        VALUES ($1, $2, NULL, FALSE, FALSE, FALSE)
        "#,
    )
    .bind(&room_id)
    .bind(&player_token)
    .execute(&state.db)
    .await
    .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to create room"))?;

    // ======================================
    // メモリ上にも部屋情報を作成
    // ======================================

    let (updates, _) = broadcast::channel(32);

    let room = Room {
        room_id: room_id.clone(),

        host_token: player_token.clone(),
        guest_token: None,

        host_ready: false,
        guest_ready: false,

        started: false,
        host_rematch_ready: false,
        guest_rematch_ready: false,

        game: None,

        updates,
    };

    let view = room.to_view();

    {
        let mut rooms = state.rooms.lock().await;
        rooms.insert(room_id.clone(), room);
    }
    logging::event("room.created", Some(&room_id), "role=host");

    // ======================================
    // レスポンス
    // ======================================

    Ok(Json(CreateRoomResponse {
        room_id,
        player_token,
        role: "host".to_string(),
        room: view,
    }))
}

#[derive(Deserialize)]
pub struct RematchRequest {
    player_token: String,
    ready: bool,
}

pub async fn set_rematch_ready(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<RematchRequest>,
) -> Result<Json<RoomView>, ApiError> {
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

    if !room
        .game
        .as_ref()
        .is_some_and(|game| game.summary().winner.is_some())
    {
        return Err(api_error(StatusCode::CONFLICT, "Game has not ended"));
    }

    match role {
        crate::models::hex_game::pieces::kind::Side::Attacker => room.host_rematch_ready = request.ready,
        crate::models::hex_game::pieces::kind::Side::Defender=> room.guest_rematch_ready = request.ready,
    }

    let mut rematch_started = false;
    if room.host_rematch_ready && room.guest_rematch_ready {
        room.game = Some(Game::new());
        room.host_rematch_ready = false;
        room.guest_rematch_ready = false;
        rematch_started = true;
    }

    persist_room(&state.db, room).await.map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to save room state",
        )
    })?;

    let view = room.to_view();
    logging::event(
        "room.rematch_ready",
        Some(&room_id),
        &format!("role={role:?} ready={}", request.ready),
    );
    if rematch_started {
        logging::event("game.rematch_started", Some(&room_id), "status=started");
    }
    room.notify();
    Ok(Json(view))
}

// ==========================================
// 部屋情報取得 API
// GET /api/rooms/{room_id}
// ==========================================

pub async fn get_room(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
) -> Result<Json<RoomView>, ApiError> {
    // PostgreSQLから部屋情報を取得
    let room = sqlx::query_as::<
        _,
        (
            String,
            bool,
            bool,
            bool,
            bool,
            bool,
            bool,
            Option<sqlx::types::Json<Game>>,
        ),
    >(
        r#"
        SELECT
            room_id,
            host_ready,
            guest_ready,
            (guest_token IS NOT NULL) AS guest_joined,
            started,
            host_rematch_ready,
            guest_rematch_ready,
            game_state
        FROM rooms
        WHERE room_id = $1
        "#,
    )
    .bind(&room_id)
    .fetch_optional(&state.db)
    .await
    .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;

    // 部屋が存在しない場合
    let (
        room_id,
        host_ready,
        guest_ready,
        guest_joined,
        started,
        host_rematch_ready,
        guest_rematch_ready,
        game,
    ) = room.ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;

    // RoomViewに変換
    let view = RoomView {
        room_id,
        host_ready,
        guest_ready,
        guest_joined,
        started,
        host_rematch_ready,
        guest_rematch_ready,
        game: game.map(|state| state.0.summary()),
    };

    Ok(Json(view))
}

pub async fn join_room(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
) -> Result<Json<JoinRoomResponse>, ApiError> {
    let _room_lock = lock_room(&state, &room_id)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to lock room"))?;
    refresh_room(&state, &room_id, false)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;
    // メモリ上の部屋情報を確認
    let mut rooms = state.rooms.lock().await;

    if !rooms.contains_key(&room_id) {
        return Err(api_error(StatusCode::NOT_FOUND, "Room not found"));
    }

    // ゲスト用トークンを生成
    let player_token = Uuid::new_v4().to_string();

    // ======================================
    // PostgreSQLのゲスト参加情報を更新
    // ======================================

    let updated_token = sqlx::query_scalar::<_, String>(
        r#"
        UPDATE rooms
        SET guest_token = $2
        WHERE room_id = $1
          AND started = FALSE
          AND guest_token IS NULL
        RETURNING guest_token
        "#,
    )
    .bind(&room_id)
    .bind(&player_token)
    .fetch_optional(&state.db)
    .await
    .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to join room"))?;

    // ======================================
    // DB更新に失敗した場合の確認
    // ======================================

    if updated_token.is_none() {
        let room_status = sqlx::query_as::<_, (bool, Option<String>)>(
            r#"
            SELECT started, guest_token
            FROM rooms
            WHERE room_id = $1
            "#,
        )
        .bind(&room_id)
        .fetch_optional(&state.db)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;

        let (started, guest_token) =
            room_status.ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;

        if started {
            return Err(api_error(StatusCode::CONFLICT, "Game has already started"));
        }

        if guest_token.is_some() {
            return Err(api_error(StatusCode::CONFLICT, "Room is full"));
        }

        return Err(api_error(StatusCode::CONFLICT, "Failed to join room"));
    }

    // ======================================
    // メモリ上の部屋情報を更新
    // ======================================

    let room = rooms
        .get_mut(&room_id)
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;

    room.guest_token = Some(player_token.clone());

    persist_room(&state.db, room).await.map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to save room state",
        )
    })?;

    let view = room.to_view();
    logging::event("room.joined", Some(&room_id), "role=guest");

    // WebSocketで変更を通知
    room.notify();

    // ======================================
    // レスポンス
    // ======================================

    Ok(Json(JoinRoomResponse {
        room_id,
        player_token,
        role: "guest".to_string(),
        room: view,
    }))
}

pub async fn set_ready(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<ReadyRequest>,
) -> Result<Json<RoomView>, ApiError> {
    let _room_lock = lock_room(&state, &room_id)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to lock room"))?;
    refresh_room(&state, &room_id, false)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;
    // メモリ上の部屋情報を確認
    let mut rooms = state.rooms.lock().await;

    if !rooms.contains_key(&room_id) {
        return Err(api_error(StatusCode::NOT_FOUND, "Room not found"));
    }

    // ======================================
    // PostgreSQLの準備状態を更新
    // ======================================

    let updated = sqlx::query_as::<_, (bool, bool, bool)>(
        r#"
        UPDATE rooms
        SET
            host_ready = CASE
                WHEN host_token = $2 THEN $3
                ELSE host_ready
            END,
            guest_ready = CASE
                WHEN guest_token = $2 THEN $3
                ELSE guest_ready
            END
        WHERE room_id = $1
          AND started = FALSE
          AND (host_token = $2 OR guest_token = $2)
        RETURNING host_ready, guest_ready, started
        "#,
    )
    .bind(&room_id)
    .bind(&request.player_token)
    .bind(request.ready)
    .fetch_optional(&state.db)
    .await
    .map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to update ready status",
        )
    })?;

    // ======================================
    // 更新できなかった場合の確認
    // ======================================

    let (host_ready, guest_ready, _started) = match updated {
        Some(status) => status,

        None => {
            let room_status = sqlx::query_as::<_, (bool, String, Option<String>)>(
                r#"
                    SELECT started, host_token, guest_token
                    FROM rooms
                    WHERE room_id = $1
                    "#,
            )
            .bind(&room_id)
            .fetch_optional(&state.db)
            .await
            .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;

            let (started, host_token, guest_token) =
                room_status.ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;

            if started {
                return Err(api_error(StatusCode::CONFLICT, "Game has already started"));
            }

            if host_token != request.player_token
                && guest_token.as_deref() != Some(request.player_token.as_str())
            {
                return Err(api_error(StatusCode::UNAUTHORIZED, "Invalid player token"));
            }

            return Err(api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Failed to update ready status",
            ));
        }
    };

    // ======================================
    // メモリ上の部屋情報を更新
    // ======================================

    let room = rooms
        .get_mut(&room_id)
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;

    room.host_ready = host_ready;
    room.guest_ready = guest_ready;

    persist_room(&state.db, room).await.map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to save room state",
        )
    })?;

    let view = room.to_view();
    logging::event(
        "room.ready_changed",
        Some(&room_id),
        &format!("host_ready={host_ready} guest_ready={guest_ready}"),
    );

    // WebSocketで変更を通知
    room.notify();

    // ======================================
    // レスポンス
    // ======================================

    Ok(Json(view))
}

pub async fn start_game(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(request): Json<StartRequest>,
) -> Result<Json<RoomView>, ApiError> {
    let _room_lock = lock_room(&state, &room_id)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to lock room"))?;
    refresh_room(&state, &room_id, false)
        .await
        .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;
    // メモリ上の部屋情報を確認
    let mut rooms = state.rooms.lock().await;

    if !rooms.contains_key(&room_id) {
        return Err(api_error(StatusCode::NOT_FOUND, "Room not found"));
    }

    // ======================================
    // PostgreSQLでゲーム開始条件を確認・更新
    // ======================================

    // Write the initial game state in the same statement as `started`, so a
    // process restart cannot leave a started room without a restorable game.
    let game = Game::new();
    let game_state = serde_json::to_value(&game).map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to encode game state",
        )
    })?;

    let updated = sqlx::query_as::<_, (bool, bool, bool)>(
        r#"
        UPDATE rooms
        SET started = TRUE, game_state = $3
        WHERE room_id = $1
          AND host_token = $2
          AND guest_token IS NOT NULL
          AND host_ready = TRUE
          AND guest_ready = TRUE
          AND started = FALSE
        RETURNING host_ready, guest_ready, started
        "#,
    )
    .bind(&room_id)
    .bind(&request.player_token)
    .bind(sqlx::types::Json(game_state))
    .fetch_optional(&state.db)
    .await
    .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to start game"))?;

    // ======================================
    // 更新できなかった場合の確認
    // ======================================

    let (host_ready, guest_ready, started) = match updated {
        Some(status) => status,

        None => {
            let room_status = sqlx::query_as::<_, (bool, String, Option<String>, bool, bool)>(
                r#"
                    SELECT
                        started,
                        host_token,
                        guest_token,
                        host_ready,
                        guest_ready
                    FROM rooms
                    WHERE room_id = $1
                    "#,
            )
            .bind(&room_id)
            .fetch_optional(&state.db)
            .await
            .map_err(|_| api_error(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch room"))?;

            let (started, host_token, guest_token, host_ready, guest_ready) =
                room_status.ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;

            // ホスト本人か確認
            if host_token != request.player_token {
                return Err(api_error(
                    StatusCode::FORBIDDEN,
                    "Only the host can start the game",
                ));
            }

            // ゲストの参加確認
            if guest_token.is_none() {
                return Err(api_error(StatusCode::CONFLICT, "Waiting for opponent"));
            }

            // 両プレイヤーの準備状態を確認
            if !host_ready || !guest_ready {
                return Err(api_error(
                    StatusCode::CONFLICT,
                    "Both players must be ready",
                ));
            }

            // ゲーム開始済みか確認
            if started {
                return Err(api_error(StatusCode::CONFLICT, "Game has already started"));
            }

            return Err(api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Failed to start game",
            ));
        }
    };

    // ======================================
    // メモリ上の部屋情報を更新
    // ======================================

    let room = rooms
        .get_mut(&room_id)
        .ok_or_else(|| api_error(StatusCode::NOT_FOUND, "Room not found"))?;

    room.host_ready = host_ready;
    room.guest_ready = guest_ready;
    room.started = started;
    room.game = Some(game);

    persist_room(&state.db, room).await.map_err(|_| {
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to save room state",
        )
    })?;

    let view = room.to_view();
    logging::event("game.started", Some(&room_id), "status=started");

    // WebSocketで変更を通知
    room.notify();

    // ======================================
    // レスポンス
    // ======================================

    Ok(Json(view))
}
