use serde::Serialize;

use super::board::{coord::Coord, grid::Board};
use super::pieces::kind::{PieceKind, Side};

/// 画面に送るタイル1枚の情報。匿名駒の効果の残りなど、内部の情報は含めない
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct TileView {
    pub coord: Coord,
    pub is_core: bool,
    pub immobile_turns: u8,
    pub barrier: u8,
    /// 見えるのは自分の駒だけ。相手の駒は None になる
    pub piece: Option<PieceKind>,
}

#[derive(Clone, Debug, Serialize)]
pub struct BoardView {
    pub tiles: Vec<TileView>,
}

/// `viewer` の陣営から見える盤面を作る
pub fn board_view_for(board: &Board, viewer: Side) -> BoardView {
    let tiles = board
        .tiles()
        .iter()
        .map(|t| TileView {
            coord: t.coord,
            is_core: t.is_core,
            immobile_turns: t.immobile_turns,
            barrier: t.barrier,
            piece: t.piece.filter(|p| p.side() == viewer),
        })
        .collect();
    BoardView { tiles }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn find(view: &BoardView, q: i32, r: i32) -> &TileView {
        view.tiles
            .iter()
            .find(|t| t.coord == Coord::new(q, r))
            .unwrap()
    }

    #[test]
    fn viewer_sees_only_own_pieces() {
        let mut board = Board::new();
        board.tile_mut(Coord::new(5, 0)).unwrap().place(PieceKind::Distributed).unwrap();
        board.tile_mut(Coord::new(-5, 0)).unwrap().place(PieceKind::Vpn).unwrap();

        let attacker = board_view_for(&board, Side::Attacker);
        assert_eq!(find(&attacker, 5, 0).piece, Some(PieceKind::Distributed));
        assert_eq!(find(&attacker, -5, 0).piece, None);

        let defender = board_view_for(&board, Side::Defender);
        assert_eq!(find(&defender, 5, 0).piece, None);
        assert_eq!(find(&defender, -5, 0).piece, Some(PieceKind::Vpn));
    }

    #[test]
    fn core_and_immobile_tiles_are_visible_to_both() {
        let mut board = Board::new();
        let tile = board.tile_mut(Coord::new(5, 0)).unwrap();
        tile.place(PieceKind::Distributed).unwrap();
        tile.destroy();

        for side in [Side::Attacker, Side::Defender] {
            let view = board_view_for(&board, side);
            assert!(find(&view, 0, 0).is_core);
            assert_eq!(find(&view, 5, 0).immobile_turns, 1);
            assert_eq!(find(&view, 5, 0).piece, None);
        }
    }

    #[test]
    fn view_has_all_91_tiles() {
        let view = board_view_for(&Board::new(), Side::Attacker);
        assert_eq!(view.tiles.len(), 91);
    }
}
