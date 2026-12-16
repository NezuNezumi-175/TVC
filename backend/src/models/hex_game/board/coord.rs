// models/hex_game/board/coord.rs
use serde::{Deserialize, Serialize};

/// 中心から外周までの距離（企画書の「半径5」）
pub const BOARD_RADIUS: i32 = 5;

/// 隣接する6方向
const DIRECTIONS: [(i32, i32); 6] = [(1, 0), (1, -1), (0, -1), (-1, 0), (-1, 1), (0, 1)];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Coord {
    pub q: i32,
    pub r: i32,
}

impl Coord {
    pub const CENTER: Coord = Coord { q: 0, r: 0 };

    pub fn new(q: i32, r: i32) -> Self {
        Self { q, r }
    }

    /// 中心タイルまでの距離
    pub fn distance_from_center(self) -> i32 {
        (self.q.abs() + self.r.abs() + (self.q + self.r).abs()) / 2
    }

    pub fn is_on_board(self) -> bool {
        self.distance_from_center() <= BOARD_RADIUS
    }

    /// 外周タイルか（攻撃側の最初の駒は外周、バックアップ駒は外周以外）
    pub fn is_outer_ring(self) -> bool {
        self.distance_from_center() == BOARD_RADIUS
    }

    /// 盤面上にある隣接タイル（最大6つ）
    pub fn neighbors(self) -> Vec<Coord> {
        DIRECTIONS
            .iter()
            .map(|(dq, dr)| Coord::new(self.q + dq, self.r + dr))
            .filter(|c| c.is_on_board())
            .collect()
    }
}

/// 盤面上のすべてのタイル
pub fn all_coords() -> Vec<Coord> {
    let n = BOARD_RADIUS;
    let mut coords = Vec::new();
    for q in -n..=n {
        for r in (-n).max(-q - n)..=n.min(-q + n) {
            coords.push(Coord::new(q, r));
        }
    }
    coords
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn board_has_91_tiles_for_radius_5() {
        assert_eq!(all_coords().len(), 91);
    }

    #[test]
    fn center_has_six_neighbors() {
        assert_eq!(Coord::CENTER.neighbors().len(), 6);
    }

    #[test]
    fn corner_has_three_neighbors() {
        assert_eq!(Coord::new(5, 0).neighbors().len(), 3);
    }

    #[test]
    fn outer_ring_has_30_tiles() {
        let count = all_coords().iter().filter(|c| c.is_outer_ring()).count();
        assert_eq!(count, 30);
    }
}