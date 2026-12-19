export type Side = "Attacker" | "Defender";
export type PieceKind =
  | "Distributed"
  | "Anonymous"
  | "Attack"
  | "DDoS"
  | "Trojan"
  | "Vpn"
  | "FW"
  | "DDoSScrubbing"
  | "Secure"
  | "AntiVirus"
  | "Backup";

/** 駒をどこに置けるか */
export type PlacementRange = "Adjacent" | "TwoAway" | "SetupOnly";

export type PieceSpec = {
  side: Side;
  range: PlacementRange;
  /** 攻撃回数への換算（0なら、攻撃回数には関係しない） */
  attackWeight: number;
  /** 1ターンに置ける数の上限（省略すると、駒の種類ごとの制限はない） */
  perTurnLimit?: number;
  gameLimit?: number;
  cooldownTurns?: number;
};

/** 駒ごとの設定。新しい駒を足すときは、ここに1件足す */
export const PIECES: Record<PieceKind, PieceSpec> = {
  Distributed: { side: "Attacker", range: "Adjacent", attackWeight: 0 },
  Anonymous: { side: "Attacker", range: "Adjacent", attackWeight: 0 },
  Attack: {
    side: "Attacker",
    range: "Adjacent",
    attackWeight: 1,
    perTurnLimit: 1,
  },
  DDoS: {
    side: "Attacker",
    range: "Adjacent",
    attackWeight: 2,
    perTurnLimit: 1,
    gameLimit: 3,
  },
  Vpn: { side: "Defender", range: "Adjacent", attackWeight: 0 },
  FW: {
    side: "Defender",
    range: "Adjacent",
    attackWeight: 0,
    gameLimit: 5,
  },
  DDoSScrubbing: {
    side: "Defender",
    range: "Adjacent",
    attackWeight: 0,
    gameLimit: 2,
  },
  Secure: {
    side: "Defender",
    range: "Adjacent",
    attackWeight: 0,
    perTurnLimit: 1,
  },
  AntiVirus: {
    side: "Defender",
    range: "Adjacent",
    attackWeight: 1,
    perTurnLimit: 1,
  },
  Backup: { side: "Defender", range: "SetupOnly", attackWeight: 0 },
  Trojan: {
    side: "Attacker",
    range: "TwoAway",
    attackWeight: 0,
    cooldownTurns: 2,
  },
};

const PIECE_KINDS = Object.keys(PIECES) as PieceKind[];

export const isPieceKind = (value: unknown): value is PieceKind =>
  typeof value === "string" && PIECE_KINDS.includes(value as PieceKind);

export const sideOf = (kind: PieceKind): Side => PIECES[kind].side;
