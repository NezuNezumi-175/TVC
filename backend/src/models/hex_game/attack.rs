use super::board::{coord::Coord, grid::Board};
use super::flags::Flags;
use super::pieces::kind::{PieceKind, Side};

/// 攻撃回数。攻撃側は攻撃駒、防衛側はアンチウイルス駒、それぞれ自身の個数と同じ回数になる。
/// 他の駒（分散駒、VPN駒など）は数えない。
pub fn attack_count(board: &Board, side: Side) -> usize {
    let attack_piece = match side {
        Side::Attacker => PieceKind::Attack,
        Side::Defender => PieceKind::AntiVirus,
    };
    board.count_of(attack_piece)
}

/// フラッグの中から、攻撃回数ぶんだけランダムに攻撃対象を選ぶ（同じタイルが複数回選ばれてもよい）。
/// `pick(n)` は 0〜n-1 のどれかを返す関数。
pub fn choose_targets(
    flags: &[Coord],
    count: usize,
    pick: &mut impl FnMut(usize) -> usize,
) -> Vec<Coord> {
    if flags.is_empty() {
        return Vec::new();
    }
    (0..count)
        .map(|_| flags[pick(flags.len()) % flags.len()])
        .collect()
}

#[derive(Debug, Default)]
pub struct AttackReport {
    /// 破壊された駒（場所と種類）
    pub destroyed: Vec<(Coord, PieceKind)>,
    /// 核サーバーへの攻撃が成立した回数
    pub core_hits: u32,
}

/// 両陣営の攻撃を同時に処理する。
/// 攻撃回数も抽選も、破壊が起きる前の盤面で決めるので、相互攻撃では両方の駒が壊れる。
pub fn resolve_attacks(
    board: &mut Board,
    flags: &Flags,
    pick: &mut impl FnMut(usize) -> usize,
) -> AttackReport {
    // 1. 攻撃対象を全部決める（まだ盤面は変えない）
    let mut hits: Vec<(Side, Coord)> = Vec::new();
    for side in [Side::Attacker, Side::Defender] {
        let count = attack_count(board, side);
        for coord in choose_targets(flags.of(side), count, pick) {
            hits.push((side, coord));
        }
    }

    // 2. 当たった結果を集める
    // バックアップ駒が1つも残っていないときだけ、核サーバーを攻撃できる
    let core_open = !board
        .tiles()
        .iter()
        .any(|t| t.piece == Some(PieceKind::Backup));
    let mut report = AttackReport::default();
    let mut to_destroy: Vec<Coord> = Vec::new();
    for (side, coord) in hits {
        let Some(tile) = board.tile(coord) else {
            continue;
        };
        if tile.is_core {
            if tile.barrier > 0 { if let Some(t) = board.tile_mut(coord) { t.barrier -= 1; } continue; }
            if side == Side::Attacker && core_open {
                report.core_hits += 1;
            }
            continue;
        }
        if let Some(piece) = tile.piece {
            if tile.barrier > 0 { if let Some(t) = board.tile_mut(coord) { t.barrier -= 1; } continue; }
            // 自分の駒は壊れない。同じタイルに何回当たっても壊れるのは1回
            if piece.side() != side && !to_destroy.contains(&coord) {
                to_destroy.push(coord);
            }
        }
    }

    // 3. まとめて破壊する
    for coord in to_destroy {
        if let Some(tile) = board.tile_mut(coord) {
            if let Some(kind) = tile.destroy() {
                report.destroyed.push((coord, kind));
            }
        }
    }
    report
}

#[cfg(test)]
mod tests {
    use super::*;

    fn put(board: &mut Board, q: i32, r: i32, kind: PieceKind) {
        board.tile_mut(Coord::new(q, r)).unwrap().place(kind).unwrap();
    }

    #[test]
    fn attack_count_is_zero_without_an_attack_piece() {
        let mut board = Board::new();
        put(&mut board, 5, 0, PieceKind::Distributed);
        put(&mut board, 4, 0, PieceKind::Anonymous);
        assert_eq!(attack_count(&board, Side::Attacker), 0);
    }

    #[test]
    fn attack_count_is_the_number_of_attack_pieces_only() {
        let mut board = Board::new();
        put(&mut board, 5, 0, PieceKind::Distributed);
        put(&mut board, 4, 0, PieceKind::Attack);
        put(&mut board, 4, 1, PieceKind::Anonymous);
        // 攻撃駒は1個だけなので、他の駒があっても1回
        assert_eq!(attack_count(&board, Side::Attacker), 1);

        put(&mut board, 5, -1, PieceKind::Attack);
        assert_eq!(attack_count(&board, Side::Attacker), 2);

        put(&mut board, -5, 0, PieceKind::Vpn);
        put(&mut board, -4, 0, PieceKind::AntiVirus);
        assert_eq!(attack_count(&board, Side::Defender), 1);
    }

    #[test]
    fn same_tile_can_be_chosen_multiple_times() {
        let flags = [Coord::new(1, 0), Coord::new(2, 0)];
        let mut pick = |_n: usize| 0;
        let targets = choose_targets(&flags, 3, &mut pick);
        assert_eq!(targets, vec![Coord::new(1, 0); 3]);
    }

    #[test]
    fn no_flags_means_no_attack() {
        let mut board = Board::new();
        put(&mut board, 4, 0, PieceKind::Attack);
        put(&mut board, -5, 0, PieceKind::Vpn);
        let mut pick = |_n: usize| 0;
        let report = resolve_attacks(&mut board, &Flags::default(), &mut pick);
        assert!(report.destroyed.is_empty());
        assert_eq!(report.core_hits, 0);
    }

    #[test]
    fn flagged_enemy_piece_is_destroyed_and_tile_becomes_immobile() {
        let mut board = Board::new();
        put(&mut board, 4, 0, PieceKind::Attack);
        put(&mut board, -5, 0, PieceKind::Vpn);
        let mut flags = Flags::default();
        flags.toggle(Side::Attacker, Coord::new(-5, 0)).unwrap();

        let mut pick = |_n: usize| 0;
        let report = resolve_attacks(&mut board, &flags, &mut pick);

        assert_eq!(report.destroyed, vec![(Coord::new(-5, 0), PieceKind::Vpn)]);
        let tile = board.tile(Coord::new(-5, 0)).unwrap();
        assert!(tile.piece.is_none());
        assert!(tile.is_immobile());
    }

    #[test]
    fn own_piece_is_never_destroyed() {
        let mut board = Board::new();
        put(&mut board, 4, 0, PieceKind::Attack);
        put(&mut board, 5, 0, PieceKind::Distributed);
        let mut flags = Flags::default();
        flags.toggle(Side::Attacker, Coord::new(5, 0)).unwrap();

        let mut pick = |_n: usize| 0;
        let report = resolve_attacks(&mut board, &flags, &mut pick);
        assert!(report.destroyed.is_empty());
        assert!(board.tile(Coord::new(5, 0)).unwrap().piece.is_some());
    }

    #[test]
    fn mutual_attack_destroys_both_pieces() {
        let mut board = Board::new();
        put(&mut board, 4, 0, PieceKind::Attack);
        put(&mut board, 5, 0, PieceKind::Distributed);
        put(&mut board, -4, 0, PieceKind::AntiVirus);
        put(&mut board, -5, 0, PieceKind::Vpn);
        let mut flags = Flags::default();
        flags.toggle(Side::Attacker, Coord::new(-5, 0)).unwrap();
        flags.toggle(Side::Defender, Coord::new(5, 0)).unwrap();

        let mut pick = |_n: usize| 0;
        let report = resolve_attacks(&mut board, &flags, &mut pick);

        assert_eq!(report.destroyed.len(), 2);
        assert!(board.tile(Coord::new(-5, 0)).unwrap().piece.is_none());
        assert!(board.tile(Coord::new(5, 0)).unwrap().piece.is_none());
        // 攻撃駒そのものは、フラッグが立っていないので無事
        assert!(board.tile(Coord::new(4, 0)).unwrap().piece.is_some());
        assert!(board.tile(Coord::new(-4, 0)).unwrap().piece.is_some());
    }

      #[test]
    fn core_can_be_hit_only_after_all_backups_are_gone() {
        let mut board = Board::new();
        put(&mut board, 5, 0, PieceKind::Attack);
        put(&mut board, 4, 0, PieceKind::Attack);
        put(&mut board, 4, 1, PieceKind::Attack); // 攻撃駒3個で攻撃3回
        let mut flags = Flags::default();
        flags.toggle(Side::Attacker, Coord::CENTER).unwrap();
        let mut pick = |_n: usize| 0;

        // バックアップ駒が残っている間は、核サーバーに当たらない
        put(&mut board, 1, 0, PieceKind::Backup);
        assert_eq!(resolve_attacks(&mut board, &flags, &mut pick).core_hits, 0);

        // バックアップ駒がなくなったら、3回当たる
        board.tile_mut(Coord::new(1, 0)).unwrap().destroy();
        assert_eq!(resolve_attacks(&mut board, &flags, &mut pick).core_hits, 3);
    }
}
