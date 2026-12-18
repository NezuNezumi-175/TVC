use sqlx::{PgPool, Postgres, Transaction, types::Json};
use tokio::sync::{OwnedSemaphorePermit, oneshot};

use crate::{
    logging,
    models::{hex_game::game::Game, room::Room},
    state::AppState,
};

/// Persist the complete authoritative room state. Private hands, decks and
/// submitted plans stay server-side in this JSON document.
pub async fn persist_room(pool: &PgPool, room: &Room) -> Result<(), sqlx::Error> {
    let game_state = room
        .game
        .as_ref()
        .map(|game| serde_json::to_value(game).expect("Game contains only serializable state"));
    sqlx::query(
        "WITH updated AS (UPDATE rooms SET host_token = $2, guest_token = $3, host_ready = $4, \
         guest_ready = $5, started = $6, host_rematch_ready = $7, \
         guest_rematch_ready = $8, game_state = $9 WHERE room_id = $1 \
         RETURNING room_id) SELECT pg_notify('room_updates', room_id) FROM updated",
    )
    .bind(&room.room_id)
    .bind(&room.host_token)
    .bind(&room.guest_token)
    .bind(room.host_ready)
    .bind(room.guest_ready)
    .bind(room.started)
    .bind(room.host_rematch_ready)
    .bind(room.guest_rematch_ready)
    .bind(game_state.map(Json))
    .execute(pool)
    .await?;
    logging::event(
        "db.room_state_saved",
        Some(&room.room_id),
        &format!(
            "started={} game_state_saved={}",
            room.started,
            room.game.is_some()
        ),
    );
    Ok(())
}

/// Restore active and waiting rooms after a process restart.
pub async fn restore_rooms(state: &AppState) -> Result<usize, sqlx::Error> {
    let records = sqlx::query_as::<
        _,
        (
            String,
            String,
            Option<String>,
            bool,
            bool,
            bool,
            bool,
            bool,
            Option<Json<serde_json::Value>>,
        ),
    >(
        "SELECT room_id, host_token, guest_token, host_ready, guest_ready, started, \
         host_rematch_ready, guest_rematch_ready, game_state FROM rooms",
    )
    .fetch_all(&state.db)
    .await?;

    let mut rooms = state.rooms.lock().await;
    for (
        room_id,
        host_token,
        guest_token,
        host_ready,
        guest_ready,
        started,
        host_rematch_ready,
        guest_rematch_ready,
        game_state,
    ) in records.iter().cloned()
    {
        let game = game_state.and_then(|state| match serde_json::from_value::<Game>(state.0) {
            Ok(game) => Some(game),
            Err(error) => {
                eprintln!("Discarding incompatible saved game for room {room_id}: {error}");
                None
            }
        });
        let (started, host_ready, guest_ready) = if started && game.is_none() {
            sqlx::query(
                "UPDATE rooms SET game_state = NULL, started = FALSE, host_ready = FALSE, guest_ready = FALSE WHERE room_id = $1",
            )
            .bind(&room_id)
            .execute(&state.db)
            .await?;
            (false, false, false)
        } else {
            (started, host_ready, guest_ready)
        };
        rooms.insert(
            room_id.clone(),
            Room::restore(
                room_id,
                host_token,
                guest_token,
                host_ready,
                guest_ready,
                started,
                host_rematch_ready,
                guest_rematch_ready,
                game,
            ),
        );
    }
    Ok(records.len())
}

/// Serialize changes to the same room across all backend instances.
pub struct RoomActionLock {
    _transaction: Transaction<'static, Postgres>,
    _permit: OwnedSemaphorePermit,
}

pub async fn lock_room(state: &AppState, room_id: &str) -> Result<RoomActionLock, sqlx::Error> {
    let permit = state
        .room_action_slots
        .clone()
        .acquire_owned()
        .await
        .expect("room action semaphore is never closed");
    let mut transaction = state.db.begin().await?;
    let lock_key = sqlx::query_scalar::<_, i64>("SELECT hashtextextended($1, 0)")
        .bind(room_id)
        .fetch_one(&mut *transaction)
        .await?;
    sqlx::query("SELECT pg_advisory_xact_lock($1)")
        .bind(lock_key)
        .execute(&mut *transaction)
        .await?;
    Ok(RoomActionLock {
        _transaction: transaction,
        _permit: permit,
    })
}

/// Reload the current room snapshot from PostgreSQL and update this process's
/// cache. The `publish` flag is used by LISTEN/NOTIFY, not by request handlers.
pub async fn refresh_room(
    state: &AppState,
    room_id: &str,
    publish: bool,
) -> Result<bool, sqlx::Error> {
    let record = sqlx::query_as::<
        _,
        (
            String,
            String,
            Option<String>,
            bool,
            bool,
            bool,
            bool,
            bool,
            Option<Json<serde_json::Value>>,
        ),
    >(
        "SELECT room_id, host_token, guest_token, host_ready, guest_ready, started, \
         host_rematch_ready, guest_rematch_ready, game_state FROM rooms WHERE room_id = $1",
    )
    .bind(room_id)
    .fetch_optional(&state.db)
    .await?;

    let mut rooms = state.rooms.lock().await;
    let Some((
        room_id,
        host_token,
        guest_token,
        host_ready,
        guest_ready,
        started,
        host_rematch_ready,
        guest_rematch_ready,
        game_state,
    )) = record
    else {
        rooms.remove(room_id);
        return Ok(false);
    };

    let game = game_state.and_then(|state| match serde_json::from_value::<Game>(state.0) {
        Ok(game) => Some(game),
        Err(error) => {
            eprintln!("Discarding incompatible saved game for room {room_id}: {error}");
            None
        }
    });
    let (started, host_ready, guest_ready) = if started && game.is_none() {
        sqlx::query(
            "UPDATE rooms SET game_state = NULL, started = FALSE, host_ready = FALSE, guest_ready = FALSE WHERE room_id = $1",
        )
        .bind(&room_id)
        .execute(&state.db)
        .await?;
        (false, false, false)
    } else {
        (started, host_ready, guest_ready)
    };

    let snapshot = Room::restore(
        room_id.clone(),
        host_token,
        guest_token,
        host_ready,
        guest_ready,
        started,
        host_rematch_ready,
        guest_rematch_ready,
        game,
    );
    if let Some(room) = rooms.get_mut(&room_id) {
        room.replace_snapshot(snapshot);
        if publish {
            room.notify();
        }
    } else {
        rooms.insert(room_id, snapshot);
    }
    Ok(true)
}

/// Consume database notifications and refresh the local WebSocket fan-out.
pub async fn listen_room_updates(
    state: AppState,
    ready: oneshot::Sender<()>,
) -> Result<(), sqlx::Error> {
    let mut listener = sqlx::postgres::PgListener::connect_with(&state.db).await?;
    listener.listen("room_updates").await?;
    logging::event("postgres.listener_ready", None, "channel=room_updates");
    let _ = ready.send(());
    loop {
        match listener.recv().await {
            Ok(notification) => {
                if let Err(error) = refresh_room(&state, notification.payload(), true).await {
                    eprintln!("Failed to refresh room from PostgreSQL notification: {error}");
                }
            }
            Err(error) => {
                eprintln!("PostgreSQL notification listener error: {error}");
                tokio::time::sleep(std::time::Duration::from_secs(2)).await;
            }
        }
    }
}
