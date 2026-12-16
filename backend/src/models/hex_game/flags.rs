use serde::{Deserialize, Serialize};

use super::board::coord::Coord;
use super::pieces::kind::Side;

/// 各陣営が立てているフラッグ（攻撃したいタイル）
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Flags {
    attacker: Vec<Coord>,
    defender: Vec<Coord>,
}

impl Flags {
    pub fn of(&self, side: Side) -> &[Coord] {
        match side {
            Side::Attacker => &self.attacker,
            Side::Defender => &self.defender,
        }
    }

    /// フラッグを設置／解除する。設置したなら true、解除したなら false を返す
    pub fn toggle(&mut self, side: Side, coord: Coord) -> Result<bool, String> {
        if !coord.is_on_board() {
            return Err("そのタイルは盤面にありません".to_string());
        }
        let list = match side {
            Side::Attacker => &mut self.attacker,
            Side::Defender => &mut self.defender,
        };
        if let Some(index) = list.iter().position(|c| *c == coord) {
            list.remove(index);
            Ok(false)
        } else {
            list.push(coord);
            Ok(true)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toggle_sets_then_clears() {
        let mut flags = Flags::default();
        let c = Coord::new(1, 0);
        assert_eq!(flags.toggle(Side::Attacker, c), Ok(true));
        assert_eq!(flags.of(Side::Attacker), &[c]);
        assert_eq!(flags.toggle(Side::Attacker, c), Ok(false));
        assert!(flags.of(Side::Attacker).is_empty());
    }

    #[test]
    fn flags_are_separate_per_side() {
        let mut flags = Flags::default();
        flags.toggle(Side::Attacker, Coord::new(1, 0)).unwrap();
        assert!(flags.of(Side::Defender).is_empty());
    }

    #[test]
    fn cannot_flag_outside_the_board() {
        let mut flags = Flags::default();
        assert!(flags.toggle(Side::Attacker, Coord::new(9, 9)).is_err());
    }
}