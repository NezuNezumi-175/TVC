use super::board::{coord::Coord, grid::Board};
use super::pieces::kind::{PieceKind, Side};

/// 1ターンに配置できる最大数（企画書の5-2）
pub const MAX_PLACEMENTS_PER_TURN: usize = 3;
/// バックアップ駒の数（企画書の6-2）
pub const BACKUP_COUNT: usize = 3;

/// PHASE 1: 攻撃側が最初の分散駒を外周に置く
pub fn place_attacker_start(board: &mut Board, coord: Coord) -> Result<(), String> {
    if !coord.is_outer_ring() {
        return Err("最初の駒は外周タイルに置いてください".to_string());
    }
    board
        .tile_mut(coord)
        .ok_or("そのタイルは盤面にありません")?
        .place(PieceKind::Distributed)
}

/// PHASE 1.5: 防衛側がバックアップ駒を外周以外に置く（合計3個）
pub fn place_backup(board: &mut Board, coord: Coord) -> Result<(), String> {
    if coord.is_outer_ring() {
        return Err("バックアップ駒は外周タイルには置けません".to_string());
    }
    let placed = board
        .tiles()
        .iter()
        .filter(|t| t.piece == Some(PieceKind::Backup))
        .count();
    if placed >= BACKUP_COUNT {
        return Err("バックアップ駒はすでに3個すべて置いてあります".to_string());
    }
    board
        .tile_mut(coord)
        .ok_or("そのタイルは盤面にありません")?
        .place(PieceKind::Backup)
}

/// PHASE 3: 通常の駒の配置。自分の陣営の駒の隣にだけ置ける。
/// `placed_this_turn` は、今ターンすでに置いた数。
/// 置けたら Ok を返すので、呼び出し側で数を1増やす。
pub fn place_piece(
    board: &mut Board,
    side: Side,
    kind: PieceKind,
    coord: Coord,
    placed_this_turn: usize,
) -> Result<(), String> {
    if kind.side() != side {
        return Err("相手陣営の駒は置けません".to_string());
    }
    if kind == PieceKind::Backup {
        return Err("バックアップ駒は配置時間にしか置けません".to_string());
    }
    if placed_this_turn >= MAX_PLACEMENTS_PER_TURN {
        return Err("1ターンに置ける駒は3個までです".to_string());
    }
    if !board.has_adjacent_piece_of(coord, side) {
        return Err("自分の陣営の駒の隣にしか置けません".to_string());
    }
    board
        .tile_mut(coord)
        .ok_or("そのタイルは盤面にありません")?
        .place(kind)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 攻撃側の最初の駒を(5,0)に置いた盤面
    fn board_with_attacker_start() -> Board {
        let mut board = Board::new();
        place_attacker_start(&mut board, Coord::new(5, 0)).unwrap();
        board
    }

    #[test]
    fn attacker_start_must_be_on_outer_ring() {
        let mut board = Board::new();
        assert!(place_attacker_start(&mut board, Coord::new(2, 0)).is_err());
        assert!(place_attacker_start(&mut board, Coord::new(5, 0)).is_ok());
    }

    #[test]
    fn backup_is_inside_only_and_limited_to_three() {
        let mut board = Board::new();
        assert!(place_backup(&mut board, Coord::new(5, 0)).is_err()); // 外周
        assert!(place_backup(&mut board, Coord::new(1, 0)).is_ok());
        assert!(place_backup(&mut board, Coord::new(-1, 0)).is_ok());
        assert!(place_backup(&mut board, Coord::new(0, 1)).is_ok());
        assert!(place_backup(&mut board, Coord::new(0, -1)).is_err()); // 4個目
    }

    #[test]
    fn can_place_next_to_own_piece() {
        let mut board = board_with_attacker_start();
        let result = place_piece(&mut board, Side::Attacker, PieceKind::Anonymous, Coord::new(4, 0), 0);
        assert!(result.is_ok());
    }

    #[test]
    fn cannot_place_away_from_own_piece() {
        let mut board = board_with_attacker_start();
        let result = place_piece(&mut board, Side::Attacker, PieceKind::Anonymous, Coord::new(2, 0), 0);
        assert!(result.is_err());
    }

    #[test]
    fn adjacent_enemy_piece_does_not_count() {
        let mut board = board_with_attacker_start();
        // 攻撃側の駒の隣に、防衛側のVPN駒は置けない
        let result = place_piece(&mut board, Side::Defender, PieceKind::Vpn, Coord::new(4, 0), 0);
        assert!(result.is_err());
    }

    #[test]
    fn cannot_place_other_sides_piece() {
        let mut board = board_with_attacker_start();
        let result = place_piece(&mut board, Side::Attacker, PieceKind::Vpn, Coord::new(4, 0), 0);
        assert!(result.is_err());
    }

    #[test]
    fn backup_cannot_be_placed_during_turn() {
        let mut board = Board::new();
        place_backup(&mut board, Coord::new(1, 0)).unwrap();
        let result = place_piece(&mut board, Side::Defender, PieceKind::Backup, Coord::new(2, 0), 0);
        assert!(result.is_err());
    }

    #[test]
    fn turn_limit_is_three_placements() {
        let mut board = board_with_attacker_start();
        // すでに3個置いたあとは置けない
        let result = place_piece(&mut board, Side::Attacker, PieceKind::Anonymous, Coord::new(4, 0), 3);
        assert!(result.is_err());
        // 2個目までなら置ける
        let result = place_piece(&mut board, Side::Attacker, PieceKind::Anonymous, Coord::new(4, 0), 2);
        assert!(result.is_ok());
    }

    #[test]
    fn can_chain_placements_within_a_turn() {
        let mut board = board_with_attacker_start();
        // (5,0)の隣に(4,0)、さらにその隣に(3,0)と順に置ける
        place_piece(&mut board, Side::Attacker, PieceKind::Distributed, Coord::new(4, 0), 0).unwrap();
        let result = place_piece(&mut board, Side::Attacker, PieceKind::Distributed, Coord::new(3, 0), 1);
        assert!(result.is_ok());
    }
}