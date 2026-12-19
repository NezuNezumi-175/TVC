use serde::{Deserialize, Serialize};

use super::attack::{attack_count, resolve_attacks};
use super::board::{coord::Coord, grid::Board};
use super::flags::Flags;
use super::phase::Phase;
use super::pieces::kind::{PieceKind, Side};
use super::placement::{self, BACKUP_COUNT, MAX_PLACEMENTS_PER_TURN};
use super::scan::{run_secure_scans, scan, ScanBudget, ScanResult};
use super::victory::judge;
use super::view::{board_view_for, BoardView};

/// 陣営ごとに別々の値を持つための入れ物
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct PerSide<T> {
    attacker: T,
    defender: T,
}

impl<T> PerSide<T> {
    fn get(&self, side: Side) -> &T {
        match side {
            Side::Attacker => &self.attacker,
            Side::Defender => &self.defender,
        }
    }

    fn get_mut(&mut self, side: Side) -> &mut T {
        match side {
            Side::Attacker => &mut self.attacker,
            Side::Defender => &mut self.defender,
        }
    }
}

/// 探知の結果の記録（初期探知は turn = 0）
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ScanRecord {
    pub turn: u32,
    pub result: ScanResult,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Game {
    board: Board,
    flags: Flags,
    scan_budget: ScanBudget,
    phase: Phase,
    turn: u32,
    core_hits: u32,
    winner: Option<Side>,
    confirmed: PerSide<bool>,
    placed_this_turn: PerSide<usize>,
    scan_records: PerSide<Vec<ScanRecord>>,
}

/// 画面に送る情報。陣営ごとに作り直したものだけを送る
#[derive(Clone, Debug, Serialize)]
pub struct GameView {
    pub board: BoardView,
    pub phase: Phase,
    pub turn: u32,
    pub core_hits: u32,
    pub winner: Option<Side>,
    pub my_flags: Vec<Coord>,
    pub my_scans_remaining: usize,
    pub my_scan_records: Vec<ScanRecord>,
    pub my_attack_count: usize,
    pub my_placements_left: usize,
    pub waiting_for_opponent: bool,
}

/// 両陣営に同じ内容を送ってよい、ルーム通知用の情報（盤面は含めない）
#[derive(Clone, Debug, Serialize)]
pub struct GameSummary {
    pub phase: Phase,
    pub turn: u32,
    pub core_hits: u32,
    pub winner: Option<Side>,
}

impl Game {
    pub fn new() -> Self {
        Self {
            board: Board::new(),
            flags: Flags::default(),
            scan_budget: ScanBudget::new(),
            phase: Phase::AttackerStart,
            turn: 1,
            core_hits: 0,
            winner: None,
            confirmed: PerSide::default(),
            placed_this_turn: PerSide::default(),
            scan_records: PerSide::default(),
        }
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    pub fn turn(&self) -> u32 {
        self.turn
    }

    pub fn winner(&self) -> Option<Side> {
        self.winner
    }

    // ---------- 場面のチェック ----------

    fn require_phase(&self, expected: Phase) -> Result<(), String> {
        if self.phase != expected {
            return Err("今はその操作ができる場面ではありません".to_string());
        }
        Ok(())
    }

    /// 場面が合っていて、まだ確定していないこと
    fn require_active(&self, side: Side, expected: Phase) -> Result<(), String> {
        self.require_phase(expected)?;
        if *self.confirmed.get(side) {
            return Err("すでに確定しています".to_string());
        }
        Ok(())
    }

    // ---------- PHASE 1〜2 ----------

    pub fn start_attacker(&mut self, coord: Coord) -> Result<(), String> {
        self.require_phase(Phase::AttackerStart)?;
        placement::place_attacker_start(&mut self.board, coord)?;
        self.phase = Phase::BackupPlacement;
        Ok(())
    }

    pub fn place_backup(&mut self, coord: Coord) -> Result<(), String> {
        self.require_phase(Phase::BackupPlacement)?;
        placement::place_backup(&mut self.board, coord)?;
        if self.board.count_of(PieceKind::Backup) >= BACKUP_COUNT {
            self.phase = Phase::InitialScan;
        }
        Ok(())
    }

    pub fn initial_scan(&mut self, side: Side, coord: Coord) -> Result<ScanResult, String> {
        self.require_active(side, Phase::InitialScan)?;
        if self.scan_budget.remaining(side) == 0 {
            return Err("探知の回数を使い切りました".to_string());
        }
        let result = scan(&mut self.board, side, coord)?;
        self.scan_budget.use_one(side)?;
        self.scan_records.get_mut(side).push(ScanRecord { turn: 0, result });
        Ok(result)
    }

    // ---------- PHASE 3 ----------

    pub fn place(&mut self, side: Side, kind: PieceKind, coord: Coord) -> Result<(), String> {
        self.require_active(side, Phase::Planning)?;
        let placed = *self.placed_this_turn.get(side);
        placement::place_piece(&mut self.board, side, kind, coord, placed)?;
        self.board.tile_mut(coord).unwrap().placed_turn = self.turn;
        *self.placed_this_turn.get_mut(side) += 1;
        Ok(())
    }

    /// 匿名駒を分散駒に変える（元には戻せない）
    pub fn transform_anonymous(&mut self, side: Side, coord: Coord) -> Result<(), String> {
        self.require_active(side, Phase::Planning)?;
        if side != Side::Attacker {
            return Err("匿名駒を持っているのは攻撃側だけです".to_string());
        }
        let tile = self
            .board
            .tile_mut(coord)
            .ok_or("そのタイルは盤面にありません")?;
        if tile.piece != Some(PieceKind::Anonymous) {
            return Err("匿名駒ではありません".to_string());
        }
        tile.piece = Some(PieceKind::Distributed);
        tile.scan_immune = false;
        Ok(())
    }

    pub fn toggle_flag(&mut self, side: Side, coord: Coord) -> Result<bool, String> {
        self.require_active(side, Phase::Planning)?;
        self.flags.toggle(side, coord)
    }

    // ---------- 確定とターンの処理 ----------

    /// 「初期探知を終える」または「行動を確定する」。
    /// 両陣営が押したら次へ進む。`pick` は攻撃対象を選ぶ乱数（0〜n-1を返す関数）。
    pub fn confirm(
        &mut self,
        side: Side,
        pick: &mut impl FnMut(usize) -> usize,
    ) -> Result<(), String> {
        if !matches!(self.phase, Phase::InitialScan | Phase::Planning) {
            return Err("今は確定する場面ではありません".to_string());
        }
        if *self.confirmed.get(side) {
            return Err("すでに確定しています".to_string());
        }
        *self.confirmed.get_mut(side) = true;

        if self.confirmed.attacker && self.confirmed.defender {
            self.confirmed = PerSide::default();
            if self.phase == Phase::InitialScan {
                self.phase = Phase::Planning;
            } else {
                self.end_turn(pick);
            }
        }
        Ok(())
    }

    /// PHASE 4（処理）と PHASE 5（クリア判定）
    fn end_turn(&mut self, pick: &mut impl FnMut(usize) -> usize) {
        // 不動タイルの残りターンを減らす。
        // 先に減らすので、このあとの攻撃で壊れたタイルは、次のターンの間ずっと不動になる
        self.board.tick_immobile();

        resolve_barrier_effects(&mut self.board, self.turn);

        let report = resolve_attacks(&mut self.board, &self.flags, pick);
        self.core_hits += report.core_hits;

        for result in run_secure_scans(&mut self.board, self.turn) {
            self.scan_records
                .defender
                .push(ScanRecord { turn: self.turn, result });
        }

        if let Some(winner) = judge(self.core_hits, self.turn) {
            self.winner = Some(winner);
            self.phase = Phase::Finished;
            return;
        }
        self.turn += 1;
        self.placed_this_turn = PerSide::default();
    }

    // ---------- 画面に送る情報 ----------

    pub fn view_for(&self, side: Side) -> GameView {
        let placed = *self.placed_this_turn.get(side);
        GameView {
            board: board_view_for(&self.board, side),
            phase: self.phase,
            turn: self.turn,
            core_hits: self.core_hits,
            winner: self.winner,
            my_flags: self.flags.of(side).to_vec(),
            my_scans_remaining: self.scan_budget.remaining(side),
            my_scan_records: self.scan_records.get(side).clone(),
            my_attack_count: attack_count(&self.board, side),
            my_placements_left: MAX_PLACEMENTS_PER_TURN.saturating_sub(placed),
            waiting_for_opponent: *self.confirmed.get(side) && !*self.confirmed.get(opposite(side)),
        }
    }

        pub fn summary(&self) -> GameSummary {
        GameSummary {
            phase: self.phase,
            turn: self.turn,
            core_hits: self.core_hits,
            winner: self.winner,
        }
    }
}

fn resolve_barrier_effects(board: &mut Board, turn: u32) {
    let firewalls: Vec<_> = board.tiles().iter()
        .filter(|t| t.piece == Some(PieceKind::Fw)).map(|t| t.coord).collect();
    for &coord in &firewalls {
        if board.tile(coord).is_some_and(|t| t.placed_turn == turn) {
            for neighbor in coord.neighbors() {
                if let Some(tile) = board.tile_mut(neighbor) {
                    if tile.piece.is_some_and(|p| p.side() == Side::Defender) {
                        tile.barrier = tile.barrier.saturating_add(1);
                    }
                }
            }
        }
    }
    let scrubbers: Vec<_> = board.tiles().iter()
        .filter(|t| t.piece == Some(PieceKind::DDoSScrubbing)).map(|t| (t.coord, t.placed_turn)).collect();
    for (coord, placed_turn) in scrubbers {
        let adjacent: Vec<_> = coord.neighbors().into_iter().filter(|n|
            board.tile(*n).is_some_and(|t| t.piece == Some(PieceKind::Fw))
        ).collect();
        if adjacent.len() < 2 || (placed_turn != turn && !adjacent.iter().any(|n| board.tile(*n).is_some_and(|t| t.placed_turn == turn))) { continue; }
        for center in std::iter::once(coord).chain(adjacent) {
            for neighbor in center.neighbors() {
                if let Some(tile) = board.tile_mut(neighbor) {
                    if tile.piece.is_some_and(|p| p.side() == Side::Defender) { tile.barrier = tile.barrier.max(2); }
                }
            }
        }
    }
}

fn opposite(side: Side) -> Side {
    match side {
        Side::Attacker => Side::Defender,
        Side::Defender => Side::Attacker,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn confirm_both(game: &mut Game) {
        let mut pick = |_n: usize| 0;
        game.confirm(Side::Attacker, &mut pick).unwrap();
        game.confirm(Side::Defender, &mut pick).unwrap();
    }

    /// 攻撃側の最初の駒(5,0)、バックアップ駒(1,0)(-1,0)(0,1)を置いて、初期探知の場面にする
    fn game_in_initial_scan() -> Game {
        let mut game = Game::new();
        game.start_attacker(Coord::new(5, 0)).unwrap();
        for (q, r) in [(1, 0), (-1, 0), (0, 1)] {
            game.place_backup(Coord::new(q, r)).unwrap();
        }
        game
    }

    fn game_in_planning() -> Game {
        let mut game = game_in_initial_scan();
        confirm_both(&mut game);
        game
    }

    #[test]
    fn setup_phases_advance_in_order() {
        let mut game = Game::new();
        assert_eq!(game.phase(), Phase::AttackerStart);
        assert!(game.start_attacker(Coord::new(2, 0)).is_err()); // 外周ではない
        game.start_attacker(Coord::new(5, 0)).unwrap();
        assert_eq!(game.phase(), Phase::BackupPlacement);
        game.place_backup(Coord::new(1, 0)).unwrap();
        game.place_backup(Coord::new(-1, 0)).unwrap();
        assert_eq!(game.phase(), Phase::BackupPlacement);
        game.place_backup(Coord::new(0, 1)).unwrap();
        assert_eq!(game.phase(), Phase::InitialScan);
        confirm_both(&mut game);
        assert_eq!(game.phase(), Phase::Planning);
    }

    #[test]
    fn initial_scan_result_is_visible_only_to_the_scanner() {
        let mut game = game_in_initial_scan();
        let result = game.initial_scan(Side::Defender, Coord::CENTER).unwrap();
        assert_eq!(result.count, 3);
        assert_eq!(game.view_for(Side::Defender).my_scan_records.len(), 1);
        assert!(game.view_for(Side::Attacker).my_scan_records.is_empty());
        assert_eq!(game.view_for(Side::Defender).my_scans_remaining, 2);
    }

    #[test]
    fn actions_are_rejected_in_the_wrong_phase() {
        let mut game = game_in_initial_scan();
        // 初期探知の場面では、駒の配置もフラッグもできない
        assert!(game.place(Side::Attacker, PieceKind::Distributed, Coord::new(4, 0)).is_err());
        assert!(game.toggle_flag(Side::Attacker, Coord::new(1, 0)).is_err());
    }

    #[test]
    fn placement_limit_resets_each_turn() {
        let mut game = game_in_planning();
        for (q, r) in [(4, 0), (3, 0), (2, 0)] {
            game.place(Side::Attacker, PieceKind::Distributed, Coord::new(q, r)).unwrap();
        }
        assert!(game.place(Side::Attacker, PieceKind::Distributed, Coord::new(4, 1)).is_err());
        assert_eq!(game.view_for(Side::Attacker).my_placements_left, 0);

        confirm_both(&mut game);
        assert_eq!(game.turn(), 2);
        assert!(game.place(Side::Attacker, PieceKind::Distributed, Coord::new(4, 1)).is_ok());
    }

    #[test]
    fn destroyed_tile_is_immobile_for_the_whole_next_turn() {
        let mut game = game_in_planning();
        game.place(Side::Attacker, PieceKind::Attack, Coord::new(4, 0)).unwrap();
        game.place(Side::Defender, PieceKind::Vpn, Coord::new(2, 0)).unwrap();
        game.toggle_flag(Side::Attacker, Coord::new(2, 0)).unwrap();
        confirm_both(&mut game); // ターン1の処理：VPN駒が壊れる

        let tile = game.board.tile(Coord::new(2, 0)).unwrap();
        assert!(tile.piece.is_none());
        assert_eq!(tile.immobile_turns, 1);

        // ターン2は不動なので置けない
        assert!(game.place(Side::Defender, PieceKind::Vpn, Coord::new(2, 0)).is_err());
        confirm_both(&mut game);
        // ターン3では置ける
        assert!(game.place(Side::Defender, PieceKind::Vpn, Coord::new(2, 0)).is_ok());
    }

        #[test]
    fn attacker_wins_by_hitting_the_core_three_times() {
        let mut game = game_in_planning();
        // バックアップ駒をすべて壊しておく
        for (q, r) in [(1, 0), (-1, 0), (0, 1)] {
            game.board.tile_mut(Coord::new(q, r)).unwrap().destroy();
        }
        // 最初の分散駒(5,0)の隣に、攻撃駒を3個置く
        game.place(Side::Attacker, PieceKind::Attack, Coord::new(4, 0)).unwrap();
        game.place(Side::Attacker, PieceKind::Attack, Coord::new(4, 1)).unwrap();
        game.place(Side::Attacker, PieceKind::Attack, Coord::new(5, -1)).unwrap();
        game.toggle_flag(Side::Attacker, Coord::CENTER).unwrap();
        confirm_both(&mut game); // 攻撃駒が3個なので攻撃3回

        assert_eq!(game.winner(), Some(Side::Attacker));
        assert_eq!(game.phase(), Phase::Finished);
    }

    #[test]
    fn defender_wins_after_fifteen_turns() {
        let mut game = game_in_planning();
        for _ in 0..14 {
            confirm_both(&mut game);
        }
        assert_eq!(game.winner(), None);
        confirm_both(&mut game);
        assert_eq!(game.winner(), Some(Side::Defender));
        assert_eq!(game.phase(), Phase::Finished);
        // 終わったあとは何もできない
        let mut pick = |_n: usize| 0;
        assert!(game.confirm(Side::Attacker, &mut pick).is_err());
    }

    #[test]
    fn anonymous_piece_can_transform_once() {
        let mut game = game_in_planning();
        game.place(Side::Attacker, PieceKind::Anonymous, Coord::new(4, 0)).unwrap();
        assert!(game.transform_anonymous(Side::Defender, Coord::new(4, 0)).is_err());
        game.transform_anonymous(Side::Attacker, Coord::new(4, 0)).unwrap();
        assert_eq!(
            game.board.tile(Coord::new(4, 0)).unwrap().piece,
            Some(PieceKind::Distributed)
        );
        assert!(game.transform_anonymous(Side::Attacker, Coord::new(4, 0)).is_err());
    }

    #[test]
    fn views_hide_the_opponents_pieces_and_flags() {
        let mut game = game_in_planning();
        game.toggle_flag(Side::Attacker, Coord::new(2, 0)).unwrap();

        let piece_at = |view: &GameView, q: i32, r: i32| {
            view.board.tiles.iter().find(|t| t.coord == Coord::new(q, r)).unwrap().piece
        };
        let attacker = game.view_for(Side::Attacker);
        let defender = game.view_for(Side::Defender);

        assert_eq!(piece_at(&attacker, 1, 0), None);
        assert_eq!(piece_at(&defender, 1, 0), Some(PieceKind::Backup));
        assert_eq!(attacker.my_flags.len(), 1);
        assert!(defender.my_flags.is_empty());
    }

        #[test]
    fn summary_contains_no_board_information() {
        let game = game_in_planning();
        let json = serde_json::to_string(&game.summary()).unwrap();
        assert!(!json.contains("Backup"));
        assert!(!json.contains("Distributed"));
        assert!(!json.contains("tiles"));
    }
}
