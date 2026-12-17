use serde::{Deserialize, Serialize};

use super::board::{coord::Coord, grid::Board};
use super::pieces::kind::{PieceKind, Side};

/// 初期探知の回数（企画書の5-3）
pub const INITIAL_SCANS: usize = 3;
/// セキュア駒が探知する周期（企画書の6-2）
pub const SECURE_INTERVAL_TURNS: u32 = 3;

/// 探知で分かるのは、周辺の駒の総数だけ
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScanResult {
    pub center: Coord,
    pub count: usize,
}

/// 初期探知の残り回数
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ScanBudget {
    attacker: usize,
    defender: usize,
}

impl ScanBudget {
    pub fn new() -> Self {
        Self { attacker: INITIAL_SCANS, defender: INITIAL_SCANS }
    }

    pub fn remaining(&self, side: Side) -> usize {
        match side {
            Side::Attacker => self.attacker,
            Side::Defender => self.defender,
        }
    }

    pub fn use_one(&mut self, side: Side) -> Result<(), String> {
        let remaining = match side {
            Side::Attacker => &mut self.attacker,
            Side::Defender => &mut self.defender,
        };
        if *remaining == 0 {
            return Err("探知の回数を使い切りました".to_string());
        }
        *remaining -= 1;
        Ok(())
    }
}

/// 指定タイルの周辺（隣接する最大6タイル）にある駒の総数を数える。
/// 駒の種類や陣営は結果に含めない。
pub fn scan(board: &mut Board, scanner: Side, center: Coord) -> Result<ScanResult, String> {
    if !center.is_on_board() {
        return Err("そのタイルは盤面にありません".to_string());
    }
    let mut count = 0;
    for coord in center.neighbors() {
        let Some(tile) = board.tile_mut(coord) else {
            continue;
        };
        if tile.piece.is_none() {
            continue;
        }
        // 匿名駒（攻撃側）は、防衛側の探知を1回だけ避ける
        if scanner == Side::Defender && tile.scan_immune {
            tile.scan_immune = false;
            continue;
        }
        count += 1;
    }
    Ok(ScanResult { center, count })
}

/// セキュア駒の自動探知。3ターンごと（3、6、9…ターン目）に、
/// セキュア駒がいるタイルの周辺を探知する。
pub fn run_secure_scans(board: &mut Board, turn: u32) -> Vec<ScanResult> {
    if turn == 0 || turn % SECURE_INTERVAL_TURNS != 0 {
        return Vec::new();
    }
    let centers: Vec<Coord> = board
        .tiles()
        .iter()
        .filter(|t| t.piece == Some(PieceKind::Secure))
        .map(|t| t.coord)
        .collect();
    centers
        .into_iter()
        .filter_map(|c| scan(board, Side::Defender, c).ok())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn put(board: &mut Board, q: i32, r: i32, kind: PieceKind) {
        board.tile_mut(Coord::new(q, r)).unwrap().place(kind).unwrap();
    }

    #[test]
    fn counts_pieces_of_both_sides_around_the_center() {
        let mut board = Board::new();
        put(&mut board, 1, 0, PieceKind::Distributed);
        put(&mut board, -1, 0, PieceKind::Vpn);
        let result = scan(&mut board, Side::Defender, Coord::CENTER).unwrap();
        assert_eq!(result.count, 2);
    }

    #[test]
    fn center_tile_itself_is_not_counted() {
        let mut board = Board::new();
        put(&mut board, 1, 0, PieceKind::Vpn);
        let result = scan(&mut board, Side::Defender, Coord::new(1, 0)).unwrap();
        assert_eq!(result.count, 0);
    }

    #[test]
    fn corner_scan_works() {
        let mut board = Board::new();
        put(&mut board, 4, 0, PieceKind::Vpn);
        let result = scan(&mut board, Side::Attacker, Coord::new(5, 0)).unwrap();
        assert_eq!(result.count, 1);
    }

    #[test]
    fn scan_outside_board_is_error() {
        let mut board = Board::new();
        assert!(scan(&mut board, Side::Attacker, Coord::new(9, 9)).is_err());
    }

    #[test]
    fn anonymous_piece_hides_from_the_first_defender_scan() {
        let mut board = Board::new();
        put(&mut board, 1, 0, PieceKind::Anonymous);
        assert_eq!(scan(&mut board, Side::Defender, Coord::CENTER).unwrap().count, 0);
        assert_eq!(scan(&mut board, Side::Defender, Coord::CENTER).unwrap().count, 1);
    }

    #[test]
    fn attacker_scan_does_not_use_up_anonymous_immunity() {
        let mut board = Board::new();
        put(&mut board, 1, 0, PieceKind::Anonymous);
        assert_eq!(scan(&mut board, Side::Attacker, Coord::CENTER).unwrap().count, 1);
        // 攻撃側が探知しても、防衛側への効果は残っている
        assert_eq!(scan(&mut board, Side::Defender, Coord::CENTER).unwrap().count, 0);
    }

    #[test]
    fn budget_allows_three_scans_per_side() {
        let mut budget = ScanBudget::new();
        for _ in 0..3 {
            assert!(budget.use_one(Side::Attacker).is_ok());
        }
        assert!(budget.use_one(Side::Attacker).is_err());
        assert_eq!(budget.remaining(Side::Defender), 3);
    }

    #[test]
    fn secure_scans_every_three_turns() {
        let mut board = Board::new();
        put(&mut board, -2, 0, PieceKind::Secure);
        put(&mut board, -1, 0, PieceKind::Distributed);
        assert!(run_secure_scans(&mut board, 1).is_empty());
        assert!(run_secure_scans(&mut board, 2).is_empty());
        let results = run_secure_scans(&mut board, 3);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].center, Coord::new(-2, 0));
        assert_eq!(results[0].count, 1);
        assert!(run_secure_scans(&mut board, 4).is_empty());
        assert_eq!(run_secure_scans(&mut board, 6).len(), 1);
    }
}