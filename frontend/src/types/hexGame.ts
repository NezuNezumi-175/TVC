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

export type Phase =
  | "AttackerStart"
  | "BackupPlacement"
  | "Scan"
  | "Placement"
  | "Flagging"
  | "Attack"
  | "Finished";

export interface Coord {
  q: number;
  r: number;
}

export interface TileView {
  coord: Coord;
  is_core: boolean;
  immobile_turns: number;
  piece: PieceKind | null;
  barrier: number;
  can_cancel: boolean;
}

export interface BoardView {
  tiles: TileView[];
}

export interface ScanResult {
  center: Coord;
  count: number;
}

export interface ScanRecord {
  turn: number;
  result: ScanResult;
}

export interface AttackEvent {
  side: Side;
  coord: Coord;
  source_piece?: PieceKind;
  outcome?: "destroyed" | "barrier" | "miss" | "core-hit" | "blocked" | "friendly";
  target_piece?: PieceKind;
  destroyed_piece?: PieceKind;
  barrier_piece?: PieceKind;
}

export interface GameView {
  board: BoardView;
  phase: Phase;
  turn: number;
  core_hits: number;
  winner: Side | null;
  my_flags: Coord[];
  my_scans_remaining: number;
  my_scan_records: ScanRecord[];
  attack_events: AttackEvent[];
  my_attack_count: number;
  my_kinds_placed_total: Partial<Record<PieceKind, number>>;
  my_next_available_turn: Partial<Record<PieceKind, number>>;
  my_placements_left: number;
  waiting_for_opponent: boolean;
}

export interface GameSummary {
  phase: Phase;
  turn: number;
  core_hits: number;
  winner: Side | null;
}

export interface HexRoomView {
  room_id: string;
  host_ready: boolean;
  guest_ready: boolean;
  guest_joined: boolean;
  started: boolean;
  host_rematch_ready: boolean;
  guest_rematch_ready: boolean;
  game: GameSummary | null;
}

export interface RoomSessionResponse {
  room_id: string;
  player_token: string;
  role: "host" | "guest" | string;
  room: HexRoomView;
}

export type ClientMessage =
  | { type: "start_attacker"; coord: Coord }
  | { type: "place_backup"; coord: Coord }
  | { type: "scan"; coord: Coord }
  | { type: "place"; kind: PieceKind; coord: Coord }
  | { type: "cancel_place"; coord: Coord }
  | { type: "transform"; coord: Coord }
  | { type: "toggle_flag"; coord: Coord }
  | { type: "confirm" };

export type ServerMessage =
  | { type: "state"; view: GameView }
  | { type: "error"; message: string };

export const BOARD_RADIUS = 5;

export function sideOfPiece(kind: PieceKind): Side {
  switch (kind) {
    case "Distributed":
    case "Anonymous":
    case "Attack":
    case "DDoS":
    case "Trojan":
      return "Attacker";
    case "Vpn":
    case "FW":
    case "DDoSScrubbing":
    case "Secure":
    case "AntiVirus":
    case "Backup":
      return "Defender";
  }
}

export function coordKey(coord: Coord): string {
  return `${coord.q},${coord.r}`;
}

export function sameCoord(
  a: Coord | null | undefined,
  b: Coord | null | undefined,
): boolean {
  if (!a || !b) return false;
  return a.q === b.q && a.r === b.r;
}
