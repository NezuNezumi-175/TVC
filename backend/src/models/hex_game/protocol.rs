use serde::{Deserialize, Serialize};

use super::board::coord::Coord;
use super::game::{Game, GameView};
use super::pieces::kind::{PieceKind, Side};

/// フロントから届くメッセージ
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientMessage {
    /// PHASE 1: 攻撃側の最初の分散駒
    StartAttacker { coord: Coord },
    /// PHASE 1.5: 防衛側のバックアップ駒
    PlaceBackup { coord: Coord },
    /// PHASE 2: 初期探知
    Scan { coord: Coord },
    /// PHASE 3: 駒の配置
    Place { kind: PieceKind, coord: Coord },
    /// PHASE 3: 匿名駒を分散駒に変える
    Transform { coord: Coord },
    /// PHASE 3: フラッグの設置・解除
    ToggleFlag { coord: Coord },
    /// 初期探知の終了、または行動の確定
    Confirm,
}

/// サーバーから返すメッセージ
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerMessage {
    /// 最新の状態（陣営ごとに作り直したもの）
    State { view: GameView },
    /// 操作した本人だけに返すエラー
    Error { message: String },
}

pub fn state_message(game: &Game, side: Side) -> ServerMessage {
    ServerMessage::State { view: game.view_for(side) }
}

pub fn error_message(message: String) -> ServerMessage {
    ServerMessage::Error { message }
}

/// 届いたメッセージを、ゲームの操作に振り分ける。
/// `side` は、送ってきた人の陣営（メッセージの中身ではなく、サーバー側が持っている情報を使う）。
pub fn handle_message(
    game: &mut Game,
    side: Side,
    message: ClientMessage,
    pick: &mut impl FnMut(usize) -> usize,
) -> Result<(), String> {
    match message {
        ClientMessage::StartAttacker { coord } => {
            if side != Side::Attacker {
                return Err("攻撃側だけが行えます".to_string());
            }
            game.start_attacker(coord)
        }
        ClientMessage::PlaceBackup { coord } => {
            if side != Side::Defender {
                return Err("防衛側だけが行えます".to_string());
            }
            game.place_backup(coord)
        }
        ClientMessage::Scan { coord } => game.initial_scan(side, coord).map(|_| ()),
        ClientMessage::Place { kind, coord } => game.place(side, kind, coord),
        ClientMessage::Transform { coord } => game.transform_anonymous(side, coord),
        ClientMessage::ToggleFlag { coord } => game.toggle_flag(side, coord).map(|_| ()),
        ClientMessage::Confirm => game.confirm(side, pick),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::hex_game::phase::Phase;

    /// JSONの文字列を届いたメッセージとして処理する
    fn send(game: &mut Game, side: Side, json: &str) -> Result<(), String> {
        let message: ClientMessage = serde_json::from_str(json).map_err(|e| e.to_string())?;
        let mut pick = |_n: usize| 0;
        handle_message(game, side, message, &mut pick)
    }

    fn setup_until_initial_scan() -> Game {
        let mut game = Game::new();
        send(&mut game, Side::Attacker, r#"{"type":"start_attacker","coord":{"q":5,"r":0}}"#).unwrap();
        for json in [
            r#"{"type":"place_backup","coord":{"q":1,"r":0}}"#,
            r#"{"type":"place_backup","coord":{"q":-1,"r":0}}"#,
            r#"{"type":"place_backup","coord":{"q":0,"r":1}}"#,
        ] {
            send(&mut game, Side::Defender, json).unwrap();
        }
        game
    }

    #[test]
    fn parses_each_message_shape() {
        let place: ClientMessage =
            serde_json::from_str(r#"{"type":"place","kind":"Vpn","coord":{"q":2,"r":0}}"#).unwrap();
        assert!(matches!(place, ClientMessage::Place { kind: PieceKind::Vpn, .. }));
        let confirm: ClientMessage = serde_json::from_str(r#"{"type":"confirm"}"#).unwrap();
        assert!(matches!(confirm, ClientMessage::Confirm));
    }

    #[test]
    fn broken_json_is_an_error_not_a_crash() {
        let mut game = Game::new();
        assert!(send(&mut game, Side::Attacker, "これはJSONではありません").is_err());
        assert!(send(&mut game, Side::Attacker, r#"{"type":"unknown"}"#).is_err());
    }

    #[test]
    fn setup_only_works_for_the_right_side() {
        let mut game = Game::new();
        let start = r#"{"type":"start_attacker","coord":{"q":5,"r":0}}"#;
        assert!(send(&mut game, Side::Defender, start).is_err());
        assert_eq!(game.phase(), Phase::AttackerStart);
        assert!(send(&mut game, Side::Attacker, start).is_ok());

        let backup = r#"{"type":"place_backup","coord":{"q":1,"r":0}}"#;
        assert!(send(&mut game, Side::Attacker, backup).is_err());
        assert!(send(&mut game, Side::Defender, backup).is_ok());
    }

    #[test]
    fn full_setup_reaches_planning_through_messages() {
        let mut game = setup_until_initial_scan();
        assert_eq!(game.phase(), Phase::InitialScan);
        send(&mut game, Side::Defender, r#"{"type":"scan","coord":{"q":0,"r":0}}"#).unwrap();
        send(&mut game, Side::Attacker, r#"{"type":"confirm"}"#).unwrap();
        send(&mut game, Side::Defender, r#"{"type":"confirm"}"#).unwrap();
        assert_eq!(game.phase(), Phase::Planning);
    }

    #[test]
    fn state_message_never_contains_the_opponents_pieces() {
        let game = setup_until_initial_scan();

        let to_defender = serde_json::to_string(&state_message(&game, Side::Defender)).unwrap();
        let to_attacker = serde_json::to_string(&state_message(&game, Side::Attacker)).unwrap();

        assert!(to_defender.contains(r#""type":"state""#));
        // 攻撃側の駒（分散駒）は、防衛側へ送るJSONに出てこない
        assert!(!to_defender.contains("Distributed"));
        assert!(to_defender.contains("Backup"));
        // 防衛側のバックアップ駒は、攻撃側へ送るJSONに出てこない
        assert!(!to_attacker.contains("Backup"));
        assert!(to_attacker.contains("Distributed"));
    }

    #[test]
    fn placing_on_a_hidden_enemy_piece_does_not_reveal_it() {
        let mut game = setup_until_initial_scan();
        for side in [Side::Attacker, Side::Defender] {
            send(&mut game, side, r#"{"type":"confirm"}"#).unwrap();
        }
        // 攻撃側の駒(5,0)の隣に、防衛側のバックアップ(1,0)はないので、
        // 防衛側が(2,0)を探っても、理由は「隣にしか置けません」だけになる
        let result = send(&mut game, Side::Defender, r#"{"type":"place","kind":"Vpn","coord":{"q":4,"r":0}}"#);
        assert_eq!(result, Err("自分の陣営の駒の隣にしか置けません".to_string()));
    }
}