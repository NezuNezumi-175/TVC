use super::pieces::kind::Side;

/// 核サーバーへの攻撃が成立する回数（企画書の4）
pub const CORE_HITS_TO_WIN: u32 = 3;
/// 防衛側が勝つまでのターン数（企画書の4）
pub const MAX_TURNS: u32 = 15;

/// ターンの処理が終わったあとに勝敗を判定する。
/// `finished_turn` は、今処理を終えたターンの番号（1から数える）。
pub fn judge(core_hits: u32, finished_turn: u32) -> Option<Side> {
    if core_hits >= CORE_HITS_TO_WIN {
        Some(Side::Attacker)
    } else if finished_turn >= MAX_TURNS {
        Some(Side::Defender)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attacker_wins_with_three_core_hits() {
        assert_eq!(judge(3, 5), Some(Side::Attacker));
    }

    #[test]
    fn defender_wins_when_fifteen_turns_pass() {
        assert_eq!(judge(2, 15), Some(Side::Defender));
    }

    #[test]
    fn attacker_wins_if_both_conditions_are_met_at_once() {
        assert_eq!(judge(3, 15), Some(Side::Attacker));
    }

    #[test]
    fn game_continues_otherwise() {
        assert_eq!(judge(2, 14), None);
    }
}