use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Side {
    Attacker,
    Defender,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum PieceKind {
    Distributed, // 分散駒
    Anonymous,   // 匿名駒
    Attack,      // 攻撃駒
    DDoS,        // DDoS攻撃駒
    Trojan,      // トロイの木馬
    Vpn,         // VPN駒
    #[serde(rename = "FW")]
    Fw,          // ファイアウォール
    DDoSScrubbing, // DDoSスクラビング
    Secure,      // セキュア駒
    AntiVirus,   // アンチウイルス駒
    Backup,      // バックアップ駒
}

impl PieceKind {
    pub fn side(self) -> Side {
        match self {
            Self::Distributed | Self::Anonymous | Self::Attack | Self::DDoS | Self::Trojan => Side::Attacker,
            _ => Side::Defender,
        }
    }
}
