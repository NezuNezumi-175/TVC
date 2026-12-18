use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Phase {
    /// PHASE 1: 攻撃側が最初の分散駒を外周に置く
    #[serde(alias = "attacker_start")]
    AttackerStart,
    /// PHASE 1.5: 防衛側がバックアップ駒を3個置く
    #[serde(alias = "backup_placement")]
    BackupPlacement,
    /// PHASE 2: 初期探知（双方が「終わる」を押したら次へ）
    #[serde(alias = "initial_scan")]
    InitialScan,
    /// PHASE 3: 行動決定（双方が「確定」を押したら処理へ）
    #[serde(alias = "planning")]
    Planning,
    /// PHASE 6: 勝敗が決まった
    #[serde(alias = "finished")]
    Finished,
}
