use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Phase {
    /// PHASE 1: 攻撃側が最初の分散駒を外周に置く
    AttackerStart,
    /// PHASE 1.5: 防衛側がバックアップ駒を3個置く
    BackupPlacement,
    /// PHASE 2: 初期探知（双方が「終わる」を押したら次へ）
    InitialScan,
    /// PHASE 3: 行動決定（双方が「確定」を押したら処理へ）
    Planning,
    /// PHASE 6: 勝敗が決まった
    Finished,
}