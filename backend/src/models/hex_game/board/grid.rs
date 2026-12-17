use serde::{Deserialize, Serialize};

use super::coord::{all_coords, Coord};
use super::tile::Tile;
use crate::models::hex_game::pieces::kind::{PieceKind,Side};

/// 六角形ボード全体（91タイル）
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Board {
    // 後でJSONにして送るので、HashMapではなくVecで持つ
    tiles: Vec<Tile>,
}

impl Board {
    pub fn new() -> Self {
        Self {
            tiles: all_coords().into_iter().map(Tile::new).collect(),
        }
    }

    pub fn tiles(&self) -> &[Tile] {
        &self.tiles
    }

    pub fn tile(&self, coord: Coord) -> Option<&Tile> {
        self.tiles.iter().find(|t| t.coord == coord)
    }

    pub fn tile_mut(&mut self, coord: Coord) -> Option<&mut Tile> {
        self.tiles.iter_mut().find(|t| t.coord == coord)
    }

    /// 隣のタイルに、指定した陣営の駒が1つでもあるか（配置条件に使う）
    pub fn has_adjacent_piece_of(&self, coord: Coord, side: Side) -> bool {
        coord.neighbors().into_iter().any(|n| {
            self.tile(n)
                .and_then(|t| t.piece)
                .is_some_and(|p| p.side() == side)
        })
    }

    /// 盤面上にある、指定した陣営の駒の数（攻撃回数の計算に使う）
    pub fn piece_count(&self, side: Side) -> usize {
        self.tiles
            .iter()
            .filter(|t| t.piece.is_some_and(|p| p.side() == side))
            .count()
    }

        /// 指定した種類の駒の数
    pub fn count_of(&self, kind: PieceKind) -> usize {
        self.tiles.iter().filter(|t| t.piece == Some(kind)).count()
    }

    /// 全タイルの不動の残りターンを1減らす
    pub fn tick_immobile(&mut self) {
        for tile in &mut self.tiles {
            tile.tick_immobile();
        }
    }

}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::hex_game::pieces::kind::PieceKind;

    #[test]
    fn new_board_has_91_tiles() {
        assert_eq!(Board::new().tiles().len(), 91);
    }

    #[test]
    fn only_center_is_core() {
        let board = Board::new();
        let cores: Vec<_> = board.tiles().iter().filter(|t| t.is_core).collect();
        assert_eq!(cores.len(), 1);
        assert_eq!(cores[0].coord, Coord::CENTER);
    }

    #[test]
    fn detects_adjacent_piece_of_the_same_side() {
        let mut board = Board::new();
        board
            .tile_mut(Coord::new(1, 0))
            .unwrap()
            .place(PieceKind::Distributed)
            .unwrap();

        // 隣（2,0）には攻撃側の駒がある
        assert!(board.has_adjacent_piece_of(Coord::new(2, 0), Side::Attacker));
        // 防衛側の駒ではない
        assert!(!board.has_adjacent_piece_of(Coord::new(2, 0), Side::Defender));
        // 離れた（3,0）は隣ではない
        assert!(!board.has_adjacent_piece_of(Coord::new(3, 0), Side::Attacker));
    }

    #[test]
    fn counts_pieces_per_side() {
        let mut board = Board::new();
        board.tile_mut(Coord::new(1, 0)).unwrap().place(PieceKind::Distributed).unwrap();
        board.tile_mut(Coord::new(2, 0)).unwrap().place(PieceKind::Attack).unwrap();
        board.tile_mut(Coord::new(-1, 0)).unwrap().place(PieceKind::Vpn).unwrap();

        assert_eq!(board.piece_count(Side::Attacker), 2);
        assert_eq!(board.piece_count(Side::Defender), 1);
    }

        #[test]
    fn counts_pieces_by_kind() {
        let mut board = Board::new();
        board.tile_mut(Coord::new(1, 0)).unwrap().place(PieceKind::Backup).unwrap();
        board.tile_mut(Coord::new(-1, 0)).unwrap().place(PieceKind::Backup).unwrap();
        assert_eq!(board.count_of(PieceKind::Backup), 2);
        assert_eq!(board.count_of(PieceKind::Vpn), 0);
    }

    #[test]
    fn tick_immobile_clears_all_tiles() {
        let mut board = Board::new();
        let tile = board.tile_mut(Coord::new(1, 0)).unwrap();
        tile.place(PieceKind::Vpn).unwrap();
        tile.destroy();
        board.tick_immobile();
        assert!(!board.tile(Coord::new(1, 0)).unwrap().is_immobile());
    }

}