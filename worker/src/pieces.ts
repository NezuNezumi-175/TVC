export type Side = "Attacker" | "Defender";
export type PieceKind =
  | "Distributed"
  | "Anonymous"
  | "Attack"
  | "Vpn"
  | "Secure"
  | "AntiVirus"
  | "Backup";

/** 駒をどこに置けるか */
export type PlacementRange = "Adjacent" | "SetupOnly";

export type PieceSpec = {
  side: Side;
  range: PlacementRange;
  /** 攻撃回数への換算（0なら、攻撃回数には関係しない） */
  attackWeight: number;
};

/** 駒ごとの設定。新しい駒を足すときは、ここに1件足す */
export const PIECES: Record<PieceKind, PieceSpec> = {
  Distributed: { side: "Attacker", range: "Adjacent", attackWeight: 0 },
  Anonymous: { side: "Attacker", range: "Adjacent", attackWeight: 0 },
  Attack: { side: "Attacker", range: "Adjacent", attackWeight: 1 },
  Vpn: { side: "Defender", range: "Adjacent", attackWeight: 0 },
  Secure: { side: "Defender", range: "Adjacent", attackWeight: 0 },
  AntiVirus: { side: "Defender", range: "Adjacent", attackWeight: 1 },
  Backup: { side: "Defender", range: "SetupOnly", attackWeight: 0 },
};

const PIECE_KINDS = Object.keys(PIECES) as PieceKind[];

export const isPieceKind = (value: unknown): value is PieceKind =>
  typeof value === "string" && PIECE_KINDS.includes(value as PieceKind);

export const sideOf = (kind: PieceKind): Side => PIECES[kind].side;
