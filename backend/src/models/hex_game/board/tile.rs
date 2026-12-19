use serde::{Deserialize, Serialize};

use super::coord::Coord;
use crate::models::hex_game::pieces::kind::PieceKind;

/// 破壊後に不動になるターン数（企画書の5-7）
const IMMOBILE_TURNS: u8 = 1;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Tile {
    pub coord: Coord,
    pub piece: Option<PieceKind>,
    /// 0なら通常のタイル。1以上なら不動タイルで、残りターン数を表す
    pub immobile_turns: u8,
    /// 中央の核サーバーのタイルか
    pub is_core: bool,
    pub scan_immune: bool,
    #[serde(default)]
    pub barrier: u8,
    #[serde(default)]
    pub placed_turn: u32,
}

impl Tile {
    pub fn new(coord: Coord) -> Self {
        Self {
            coord,
            piece: None,
            immobile_turns: 0,
            is_core: coord == Coord::CENTER,
            scan_immune: false,
            barrier: 0,
            placed_turn: 0,
        }
    }

    pub fn is_immobile(&self) -> bool {
        self.immobile_turns > 0
    }

    pub fn is_empty(&self) -> bool {
        self.piece.is_none()
    }

    /// 駒を置く（置けない場所ならエラー）
    pub fn place(&mut self, kind: PieceKind) -> Result<(), String> {
        if self.is_core {
            return Err("核サーバーのタイルには置けません".to_string());
        }
        if self.is_immobile() {
            return Err("不動タイルには置けません".to_string());
        }
        if self.piece.is_some() {
            return Err("そこには置けません".to_string());
        }
        self.piece = Some(kind);
        self.scan_immune = kind == PieceKind::Anonymous;
        Ok(())
    }

    /// 駒を壊して、不動タイルにする。壊した駒を返す
    pub fn destroy(&mut self) -> Option<PieceKind> {
        let destroyed = self.piece.take();
        self.scan_immune = false;
        self.barrier = 0;
        if destroyed.is_some() {
            self.immobile_turns = IMMOBILE_TURNS;
        }
        destroyed
    }

    /// ターンの終わりに呼ぶ。不動の残りターンを1減らす
    pub fn tick_immobile(&mut self) {
        self.immobile_turns = self.immobile_turns.saturating_sub(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tile() -> Tile {
        Tile::new(Coord::new(1, 0))
    }

    #[test]
    fn can_place_on_empty_tile() {
        let mut t = tile();
        assert!(t.place(PieceKind::Vpn).is_ok());
        assert_eq!(t.piece, Some(PieceKind::Vpn));
    }

    #[test]
    fn cannot_place_on_occupied_tile() {
        let mut t = tile();
        t.place(PieceKind::Vpn).unwrap();
        assert!(t.place(PieceKind::Secure).is_err());
    }

    #[test]
    fn cannot_place_on_core_tile() {
        let mut core = Tile::new(Coord::CENTER);
        assert!(core.place(PieceKind::Vpn).is_err());
    }

    #[test]
    fn destroyed_tile_is_immobile_for_one_turn() {
        let mut t = tile();
        t.place(PieceKind::Distributed).unwrap();
        assert_eq!(t.destroy(), Some(PieceKind::Distributed));
        assert!(t.is_immobile());
        assert!(t.place(PieceKind::Distributed).is_err());

        t.tick_immobile();
        assert!(!t.is_immobile());
        assert!(t.place(PieceKind::Distributed).is_ok());
    }

    #[test]
    fn destroying_empty_tile_does_not_make_it_immobile() {
        let mut t = tile();
        assert_eq!(t.destroy(), None);
        assert!(!t.is_immobile());
    }

    #[test]
fn anonymous_piece_is_scan_immune_until_destroyed() {
    let mut t = tile();
    t.place(PieceKind::Anonymous).unwrap();
    assert!(t.scan_immune);
    t.destroy();
    assert!(!t.scan_immune);
}
}
