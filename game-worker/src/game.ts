import { PIECES, isPieceKind, sideOf } from "./pieces";
const GAME_VERSION = 4;
import type { PieceKind, PlacementRange, Side } from "./pieces";
export type { PieceKind, Side };
export type Coord = { q: number; r: number };
type Tile = {
  coord: Coord;
  piece: PieceKind | null;
  immobile_turns: number;
  is_core: boolean;
  scan_immune: boolean;
  barrier: number;
  placed_turn: number;
};
type Board = { tiles: Tile[] };
type ScanResult = { center: Coord; count: number };
type ScanRecord = { turn: number; result: ScanResult };
type AttackEvent = {
  side: Side;
  coord: Coord;
  source_piece?: PieceKind;
  outcome?: "destroyed" | "barrier" | "miss" | "core-hit" | "blocked" | "friendly";
  target_piece?: PieceKind;
  destroyed_piece?: PieceKind;
  barrier_piece?: PieceKind;
};
export type Game = {
  version: number;
  placed_kinds_this_turn: Partial<Record<PieceKind, number>>;
  placed_kinds_total: Partial<Record<PieceKind, number>>;
  last_placed_turn: Partial<Record<PieceKind, number>>;
  /** 組み込み後の共有盤面（Wboard） */
  board: Board;
  /** 現ラウンドの各プレイヤーの仮盤面（Pboard） */
  player_boards: { attacker: Board; defender: Board };
  flags: { attacker: Coord[]; defender: Coord[] };
  scan_budget: { attacker: number; defender: number };
  phase:
    | "AttackerStart"
    | "BackupPlacement"
    | "Scan"
    | "Placement"
    | "Flagging"
    | "Attack"
    | "Finished";
  turn: number;
  core_hits: number;
  winner: Side | null;
  confirmed: { attacker: boolean; defender: boolean };
  placed_this_turn: { attacker: number; defender: number };
  scan_records: { attacker: ScanRecord[]; defender: ScanRecord[] };
  attack_events: AttackEvent[];
};

const dirs = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
] as const;
const key = (c: Coord) => `${c.q},${c.r}`;
const dist = (c: Coord) =>
  (Math.abs(c.q) + Math.abs(c.r) + Math.abs(c.q + c.r)) / 2;
const coords: Coord[] = [];
for (let q = -5; q <= 5; q++)
  for (let r = Math.max(-5, -q - 5); r <= Math.min(5, -q + 5); r++)
    coords.push({ q, r });
const neighbors = (c: Coord) =>
  dirs
    .map(([q, r]) => ({ q: c.q + q, r: c.r + r }))
    .filter((c) => dist(c) <= 5);

function randomIndex(limit: number): number {
  const range = 0x1_0000_0000;
  const ceiling = Math.floor(range / limit) * limit;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= ceiling);
  return value[0] % limit;
}
const indexOf = (g: Game, c: Coord) =>
  g.board.tiles.findIndex((t) => key(t.coord) === key(c));
const tileOf = (g: Game, c: Coord) => g.board.tiles[indexOf(g, c)];
const tileOfBoard = (board: Board, c: Coord) =>
  board.tiles.find((tile) => key(tile.coord) === key(c));
const boardForSide = (g: Game, side: Side) =>
  g.player_boards[side.toLowerCase() as "attacker" | "defender"];
const cloneBoard = (board: Board): Board => ({
  tiles: board.tiles.map((tile) => ({ ...tile, coord: { ...tile.coord } })),
});
const refreshPlayerBoards = (g: Game) => {
  g.player_boards = {
    attacker: cloneBoard(g.board),
    defender: cloneBoard(g.board),
  };
};
const hexDist = (a: Coord, b: Coord) =>
  (Math.abs(a.q - b.q) +
    Math.abs(a.r - b.r) +
    Math.abs(a.q + a.r - b.q - b.r)) /
  2;

const lineDirections = dirs;
const hasLinePattern = (board: Board, kinds: PieceKind[]): Coord | null => {
  for (const start of board.tiles) {
    if (start.piece !== kinds[0]) continue;
    for (const [dq, dr] of lineDirections) {
      const matches = kinds.every((kind, index) =>
        tileOfBoard(board, { q: start.coord.q + dq * index, r: start.coord.r + dr * index })?.piece === kind,
      );
      if (matches) return start.coord;
    }
  }
  return null;
};

const ATTACKER_SYNERGIES: { pieces: PieceKind[]; bonus: number }[] = [
  { pieces: ["Anonymous", "Trojan", "Attack"], bonus: 2 },
  { pieces: ["Distributed", "Attack", "Trojan"], bonus: 2 },
  { pieces: ["Distributed", "Trojan", "Attack", "DDoS"], bonus: 3 },
];
const DEFENDER_SYNERGIES: { pieces: PieceKind[]; barrier: number }[] = [
  { pieces: ["Vpn", "Secure", "AntiVirus"], barrier: 1 },
  { pieces: ["FW", "Secure", "FW"], barrier: 1 },
  { pieces: ["Backup", "Vpn", "Secure", "AntiVirus"], barrier: 2 },
];
const activeDefenderSynergies = (board: Board) =>
  DEFENDER_SYNERGIES.flatMap((synergy) => {
    const start = hasLinePattern(board, synergy.pieces);
    if (!start) return [];
    const secureIndex = synergy.pieces.indexOf("Secure");
    const direction = lineDirections.find(([dq, dr]) =>
      synergy.pieces.every((kind, index) =>
        tileOfBoard(board, { q: start.q + dq * index, r: start.r + dr * index })?.piece === kind,
      ),
    );
    return direction
      ? [{ center: { q: start.q + direction[0] * secureIndex, r: start.r + direction[1] * secureIndex }, barrier: synergy.barrier }]
      : [];
  });

/** 自陣営の駒から、置ける距離（隣は1、2マス先は2）にあるか */
const reachable = (g: Game, c: Coord, side: Side, range: PlacementRange) => {
  const want = range === "TwoAway" ? 2 : 1;
  return boardForSide(g, side).tiles.some(
    (t) => t.piece && sideOf(t.piece) === side && hexDist(t.coord, c) <= want,
  );
};

/** その駒を、次に置けるターン（周期の制限がなければ1） */
const nextAvailableTurn = (g: Game, kind: PieceKind): number => {
  const cooldown = PIECES[kind].cooldownTurns;
  const last = g.last_placed_turn[kind];
  return cooldown === undefined || last === undefined ? 1 : last + cooldown;
};
const attackCount = (g: Game, side: Side, board: Board = g.board) => {
  const baseCount = board.tiles.reduce(
    (sum, t) =>
      t.piece && sideOf(t.piece) === side
        ? sum + PIECES[t.piece].attackWeight
        : sum,
    0,
  );
  if (side !== "Attacker") return baseCount;

  const trojanBonuses = board.tiles.reduce((sum, t) => {
    if (t.piece !== "Trojan") return sum;
    const adjacentRansomware = neighbors(t.coord).filter(
      (coord) => tileOfBoard(board, coord)?.piece === "Attack",
    ).length;
    return sum + (adjacentRansomware >= 4 ? 4 : 0);
  }, 0);
  const synergyBonuses = ATTACKER_SYNERGIES.reduce(
    (sum, synergy) => sum + (hasLinePattern(board, synergy.pieces) ? synergy.bonus : 0),
    0,
  );
  return baseCount + trojanBonuses + synergyBonuses;
};

const attackSources = (g: Game, side: Side, board: Board = g.board): PieceKind[] => {
  const sources = board.tiles.flatMap((tile) =>
    tile.piece && sideOf(tile.piece) === side
      ? Array.from({ length: PIECES[tile.piece].attackWeight }, () => tile.piece!)
      : [],
  );
  if (side !== "Attacker") return sources;

  for (const tile of board.tiles) {
    if (tile.piece !== "Trojan") continue;
    const adjacentAttacks = neighbors(tile.coord).filter(
      (coord) => tileOfBoard(board, coord)?.piece === "Attack",
    ).length;
    if (adjacentAttacks >= 4) sources.push("Trojan", "Trojan", "Trojan", "Trojan");
  }
  for (const synergy of ATTACKER_SYNERGIES) {
    if (hasLinePattern(board, synergy.pieces)) {
      sources.push(...Array.from({ length: synergy.bonus }, () => synergy.pieces[synergy.pieces.length - 1]));
    }
  }
  return sources;
};
const ensure: (ok: unknown, message: string) => asserts ok = (ok, message) => {
  if (!ok) throw new Error(message);
};

export function newGame(): Game {
  const board: Board = {
    tiles: coords.map((c) => ({
      coord: { ...c },
      piece: null,
      immobile_turns: 0,
      is_core: c.q === 0 && c.r === 0,
      scan_immune: false,
      barrier: 0,
      placed_turn: 0,
    })),
  };
  return {
    version: GAME_VERSION,
    placed_kinds_this_turn: {},
    placed_kinds_total: {},
    last_placed_turn: {},
    board,
    player_boards: {
      attacker: cloneBoard(board),
      defender: cloneBoard(board),
    },
    flags: { attacker: [], defender: [] },
    scan_budget: { attacker: 3, defender: 3 },
    phase: "AttackerStart",
    turn: 1,
    core_hits: 0,
    winner: null,
    confirmed: { attacker: false, defender: false },
    placed_this_turn: { attacker: 0, defender: 0 },
    scan_records: { attacker: [], defender: [] },
    attack_events: [],
  };
}

function place(g: Game, c: Coord, p: PieceKind, board: Board = g.board) {
  const t = tileOfBoard(board, c);
  ensure(t, "そのタイルは盤面にありません");
  ensure(!t.is_core, "核サーバーのタイルには置けません");
  ensure(t.immobile_turns === 0, "不動タイルには置けません");
  ensure(!t.piece, "そこには置けません");
  t.piece = p;
  t.scan_immune = p === "Anonymous";
  t.placed_turn = g.turn;
}
function grantBarrier(g: Game, center: Coord, strength: number) {
  for (const coord of neighbors(center)) {
    const tile = tileOf(g, coord);
    if (tile?.piece && sideOf(tile.piece) === "Defender")
      tile.barrier += strength;
  }
}
function ensureBarrier(g: Game, center: Coord, minimum: number) {
  for (const coord of neighbors(center)) {
    const tile = tileOf(g, coord);
    if (tile?.piece && sideOf(tile.piece) === "Defender")
      tile.barrier = Math.max(tile.barrier, minimum);
  }
}
function resolveBarrierEffects(g: Game) {
  for (const firewall of g.board.tiles.filter(
    (tile) => tile.piece === "FW" && tile.placed_turn === g.turn,
  ))
    grantBarrier(g, firewall.coord, 1);

  for (const synergy of activeDefenderSynergies(g.board))
    ensureBarrier(g, synergy.center, synergy.barrier);
}
function resolveScrubbing(g: Game) {
  const destroyed = new Set<string>();
  for (const scrubber of g.board.tiles.filter(
    (tile) => tile.piece === "DDoSScrubbing" && tile.placed_turn === g.turn,
  )) {
    for (const coord of neighbors(scrubber.coord)) {
      const tile = tileOf(g, coord);
      if (tile?.piece === "Attack" || tile?.piece === "DDoS")
        destroyed.add(key(coord));
    }
  }
  for (const coordKey of destroyed) {
    const tile = g.board.tiles.find((candidate) => key(candidate.coord) === coordKey);
    if (!tile) continue;
    tile.piece = null;
    tile.scan_immune = false;
  }
}
function scan(g: Game, who: Side, c: Coord): ScanResult {
  ensure(dist(c) <= 5, "そのタイルは盤面にありません");
  let count = 0;
  for (const n of neighbors(c)) {
    const t = tileOf(g, n);
    if (!t?.piece) continue;
    if (who === "Defender" && t.scan_immune) {
      t.scan_immune = false;
      continue;
    }
    count++;
  }
  return { center: c, count };
}
export function gameView(g: Game, side: Side) {
  const viewBoard = g.phase === "Placement" ? boardForSide(g, side) : g.board;
  return {
    board: {
      tiles: viewBoard.tiles.map((t) => ({
        coord: t.coord,
        is_core: t.is_core,
        immobile_turns: t.immobile_turns,
        piece: t.piece && sideOf(t.piece) === side ? t.piece : null,
        barrier: side === "Defender" ? t.barrier : 0,
        can_cancel:
          g.phase === "Placement" &&
          !g.confirmed[side.toLowerCase() as "attacker" | "defender"] &&
          t.piece !== null &&
          sideOf(t.piece) === side &&
          tileOf(g, t.coord)?.piece === null,
      })),
    },
    phase: g.phase,
    turn: g.turn,
    core_hits: g.core_hits,
    winner: g.winner,
    my_flags: g.flags[side.toLowerCase() as "attacker" | "defender"],
    my_scans_remaining:
      g.scan_budget[side.toLowerCase() as "attacker" | "defender"],
    my_scan_records:
      g.scan_records[side.toLowerCase() as "attacker" | "defender"],
    attack_events: g.attack_events,
    my_attack_count: attackCount(g, side, viewBoard),
    my_kinds_placed_this_turn: Object.fromEntries(
      Object.entries(g.placed_kinds_this_turn).filter(
        ([k]) => sideOf(k as PieceKind) === side,
      ),
    ),
    my_kinds_placed_total: Object.fromEntries(
      Object.entries(g.placed_kinds_total).filter(
        ([k]) => sideOf(k as PieceKind) === side,
      ),
    ),
    my_next_available_turn: Object.fromEntries(
      (Object.keys(PIECES) as PieceKind[])
        .filter(
          (k) => sideOf(k) === side && PIECES[k].cooldownTurns !== undefined,
        )
        .map((k) => [k, nextAvailableTurn(g, k)]),
    ),
    my_placements_left: Math.max(
      0,
      3 - g.placed_this_turn[side.toLowerCase() as "attacker" | "defender"],
    ),
    waiting_for_opponent:
      g.confirmed[side.toLowerCase() as "attacker" | "defender"] &&
      !g.confirmed[side === "Attacker" ? "defender" : "attacker"],
  };
}
export function gameSummary(g: Game) {
  return {
    phase: g.phase,
    turn: g.turn,
    core_hits: g.core_hits,
    winner: g.winner,
  };
}
function mergePlayerBoards(g: Game) {
  const attacker = g.player_boards.attacker;
  const defender = g.player_boards.defender;
  for (const worldTile of g.board.tiles) {
    const attackerTile = tileOfBoard(attacker, worldTile.coord)!;
    const defenderTile = tileOfBoard(defender, worldTile.coord)!;
    const attackerChanged =
      attackerTile.piece !== worldTile.piece ||
      attackerTile.scan_immune !== worldTile.scan_immune;
    const defenderChanged =
      defenderTile.piece !== worldTile.piece ||
      defenderTile.scan_immune !== worldTile.scan_immune;

    if (attackerChanged && defenderChanged) {
      if (
        worldTile.piece === null &&
        !worldTile.is_core &&
        worldTile.immobile_turns === 0
      ) {
        worldTile.scan_immune = false;
        worldTile.immobile_turns = 1;
      }
    } else if (attackerChanged || defenderChanged) {
      const changedTile = attackerChanged ? attackerTile : defenderTile;
      const changedSide: Side = attackerChanged ? "Attacker" : "Defender";
      if (
        worldTile.piece !== null &&
        (changedTile.piece === null ||
          sideOf(worldTile.piece) !== changedSide ||
          sideOf(changedTile.piece) !== changedSide)
      )
        continue;
      worldTile.piece = changedTile.piece;
      worldTile.scan_immune = changedTile.scan_immune;
      worldTile.placed_turn = changedTile.placed_turn;
    }
  }
}
function endTurn(g: Game) {
  for (const t of g.board.tiles)
    t.immobile_turns = Math.max(0, t.immobile_turns - 1);
  mergePlayerBoards(g);
  resolveScrubbing(g);
  resolveBarrierEffects(g);
  const attackCounts: Record<Side, number> = {
    Attacker: attackCount(g, "Attacker"),
    Defender: attackCount(g, "Defender"),
  };
  const hits: { side: Side; c: Coord }[] = [];
  const attackEvents: AttackEvent[] = [];
  for (const side of ["Attacker", "Defender"] as Side[]) {
    const sources = attackSources(g, side);
    for (let i = 0; i < attackCounts[side]; i++) {
      const flags = g.flags[side.toLowerCase() as "attacker" | "defender"];
      if (flags.length) {
        const coord = flags[randomIndex(flags.length)];
        hits.push({ side, c: coord });
        attackEvents.push({
          side,
          coord,
          source_piece: sources[i],
          target_piece: tileOf(g, coord)?.piece ?? undefined,
        });
      }
    }
  }
  const coreOpen = !g.board.tiles.some((t) => t.piece === "Backup"),
    destroy = new Set<string>();
  for (let index = 0; index < hits.length; index++) {
    const h = hits[index];
    const event = attackEvents[index];
    const t = tileOf(g, h.c);
    if (!t) {
      event.outcome = "miss";
      continue;
    }
    if (t.is_core) {
      if (h.side !== "Attacker") {
        event.outcome = "miss";
        continue;
      }
      if (t.barrier > 0) {
        t.barrier--;
        event.outcome = "barrier";
        event.barrier_piece = "Backup";
        continue;
      }
      if (coreOpen) {
        g.core_hits++;
        event.outcome = "core-hit";
      } else {
        event.outcome = "blocked";
        event.barrier_piece = "Backup";
      }
      continue;
    }
    if (t.piece && sideOf(t.piece) === h.side) {
      event.outcome = "friendly";
      continue;
    }
    if (t.barrier > 0) {
      t.barrier--;
      event.outcome = "barrier";
      event.barrier_piece = t.piece ?? undefined;
      continue;
    }
    if (t.piece && sideOf(t.piece) !== h.side && !destroy.has(key(h.c))) {
      destroy.add(key(h.c));
      event.outcome = "destroyed";
      attackEvents[index].destroyed_piece = t.piece;
    } else {
      event.outcome = "miss";
    }
  }
  g.attack_events = attackEvents;
  for (const k of destroy) {
    const t = g.board.tiles.find((t) => key(t.coord) === k)!;
    if (t.piece) {
      t.piece = null;
      t.scan_immune = false;
      t.immobile_turns = 1;
    }
  }
  for (const t of g.board.tiles.filter((t) => t.piece === "Secure"))
    g.scan_records.defender.push({
        // ターン処理の最後に取得した結果は、次ターンの攻撃フェーズまで表示する。
        turn: g.turn + 1,
      result: scan(g, "Defender", t.coord),
    });
  if (g.core_hits >= 3) {
    g.winner = "Attacker";
    g.phase = "Finished";
  } else if (g.turn >= 15) {
    g.winner = "Defender";
    g.phase = "Finished";
  } else {
    g.phase = "Attack";
  }
  refreshPlayerBoards(g);
}

export function applyGameMessage(
  g: Game,
  side: Side,
  message: Record<string, unknown>,
) {
  const c = message.coord as Coord;
  const me = side.toLowerCase() as "attacker" | "defender";
  const requirePhase = (phase: Game["phase"]) =>
    ensure(g.phase === phase, "今はその操作ができる場面ではありません");
  const active = (phase: Game["phase"]) => {
    requirePhase(phase);
    ensure(!g.confirmed[me], "すでに確定しています");
  };
  switch (message.type) {
    case "start_attacker":
      requirePhase("AttackerStart");
      ensure(side === "Attacker", "攻撃側だけが行えます");
      ensure(dist(c) === 5, "最初の駒は外周タイルに置いてください");
      place(g, c, "Distributed");
      g.phase = "BackupPlacement";
      break;
    case "place_backup":
      requirePhase("BackupPlacement");
      ensure(side === "Defender", "防衛側だけが行えます");
      ensure(dist(c) < 5, "バックアップ駒は外周タイルには置けません");
      ensure(
        g.board.tiles.filter((t) => t.piece === "Backup").length < 3,
        "バックアップ駒はすでに3個すべて置いてあります",
      );
      place(g, c, "Backup");
      if (g.board.tiles.filter((t) => t.piece === "Backup").length >= 3)
        g.phase = "Scan";
      break;
    case "scan":
      active("Scan");
      ensure(g.scan_budget[me] > 0, "探知の回数を使い切りました");
      g.scan_records[me].push({ turn: g.turn, result: scan(g, side, c) });
      g.scan_budget[me]--;
      break;
    case "place": {
      active("Placement");
      const kind = message.kind as PieceKind;
      ensure(isPieceKind(kind), "駒の種類が正しくありません");
      const spec = PIECES[kind];
      ensure(spec.side === side, "相手陣営の駒は置けません");
      ensure(
        spec.range !== "SetupOnly",
        "バックアップ駒は配置時間にしか置けません",
      );
      ensure(g.placed_this_turn[me] < 3, "1ターンに置ける駒は3個までです");
      ensure(
        g.turn >= nextAvailableTurn(g, kind),
        `この駒は${nextAvailableTurn(g, kind)}ターン目から使えます`,
      );
      ensure(
        spec.perTurnLimit === undefined ||
          (g.placed_kinds_this_turn[kind] ?? 0) < spec.perTurnLimit,
        "この駒は1ターンに置ける数に達しています",
      );
      ensure(
        spec.gameLimit === undefined ||
          (g.placed_kinds_total[kind] ?? 0) < spec.gameLimit,
        "この駒はゲーム中に置ける上限に達しています",
      );
      ensure(
        reachable(g, c, side, spec.range),
        spec.range === "TwoAway"
          ? "自分の陣営の駒から2マス以内に置いてください"
          : "自分の陣営の駒の隣にしか置けません",
      );
      place(g, c, kind, boardForSide(g, side));
      g.placed_this_turn[me]++;
      g.placed_kinds_this_turn[kind] =
        (g.placed_kinds_this_turn[kind] ?? 0) + 1;
      g.placed_kinds_total[kind] = (g.placed_kinds_total[kind] ?? 0) + 1;
      g.last_placed_turn[kind] = g.turn;
      break;
    }
    case "transform":
      active("Placement");
      ensure(side === "Attacker", "匿名駒を持っているのは攻撃側だけです");
      {
        const t = tileOfBoard(boardForSide(g, side), c);
        ensure(t, "そのタイルは盤面にありません");
        ensure(t.piece === "Anonymous", "匿名駒ではありません");
        t.piece = "Distributed";
        t.scan_immune = false;
      }
      break;
    case "cancel_place": {
      active("Placement");
      const playerBoard = boardForSide(g, side);
      const playerTile = tileOfBoard(playerBoard, c);
      const worldTile = tileOf(g, c);
      ensure(playerTile && worldTile, "そのタイルは盤面にありません");
      ensure(
        worldTile.piece === null &&
          playerTile.piece !== null &&
          sideOf(playerTile.piece) === side,
        "取り消せる仮置きの駒がありません",
      );

      const kind = playerTile.piece;
      playerTile.piece = null;
      playerTile.scan_immune = worldTile.scan_immune;
      playerTile.placed_turn = worldTile.placed_turn;
      g.placed_this_turn[me] = Math.max(0, g.placed_this_turn[me] - 1);
      for (const record of [
        g.placed_kinds_this_turn,
        g.placed_kinds_total,
      ]) {
        const count = (record[kind] ?? 0) - 1;
        if (count <= 0) delete record[kind];
        else record[kind] = count;
      }
      if (g.last_placed_turn[kind] === g.turn)
        delete g.last_placed_turn[kind];
      break;
    }
    case "toggle_flag":
      active("Flagging");
      ensure(dist(c) <= 5, "そのタイルは盤面にありません");
      {
        const flags = g.flags[me],
          i = flags.findIndex((f) => key(f) === key(c));
        if (i >= 0) flags.splice(i, 1);
        else flags.push(c);
      }
      break;
    case "confirm":
      ensure(
        ["Scan", "Placement", "Flagging", "Attack"].includes(g.phase),
        "今は確定する場面ではありません",
      );
      ensure(!g.confirmed[me], "すでに確定しています");
      g.confirmed[me] = true;
      if (g.confirmed.attacker && g.confirmed.defender) {
        g.confirmed = { attacker: false, defender: false };
        if (g.phase === "Scan") {
          g.phase = "Placement";
          refreshPlayerBoards(g);
        } else if (g.phase === "Placement") {
          mergePlayerBoards(g);
          g.phase = "Flagging";
          refreshPlayerBoards(g);
        } else if (g.phase === "Flagging") {
          endTurn(g);
        } else {
          g.turn++;
          g.placed_this_turn = { attacker: 0, defender: 0 };
          g.placed_kinds_this_turn = {};
          g.scan_budget = { attacker: 3, defender: 3 };
          g.attack_events = [];
          g.phase = "Scan";
          refreshPlayerBoards(g);
        }
      }
      break;
    default:
      throw new Error("メッセージ形式が正しくありません");
  }
  return gameView(g, side);
}

export function parseGame(raw: unknown): Game {
  const g = raw as Game;
  ensure(
    g && Array.isArray(g.board?.tiles) && g.board.tiles.length === 91,
    "保存されたゲーム状態が不正です",
  );
  // 旧ターン構成の保存状態を、新しいフェーズ進行へ引き継ぐ。
  if (g.version === 3) {
    const oldPhase = (g as { phase: string }).phase;
    if (oldPhase === "InitialScan") {
      g.phase = "Scan";
      g.scan_budget = { attacker: 3, defender: 3 };
    }
    if (oldPhase === "Planning") g.phase = "Flagging";
    g.version = GAME_VERSION;
  }
  ensure(g.version === GAME_VERSION, "保存されたゲーム状態が不正です");
  g.placed_kinds_total ??= {};
  g.attack_events ??= [];
  if (
    !g.player_boards ||
    !Array.isArray(g.player_boards.attacker?.tiles) ||
    !Array.isArray(g.player_boards.defender?.tiles)
  )
    refreshPlayerBoards(g);
  ensure(
    [
      "AttackerStart",
      "BackupPlacement",
      "Scan",
      "Placement",
      "Flagging",
      "Attack",
      "Finished",
    ].includes(g.phase),
    "保存されたゲーム状態が不正です",
  );
  const found = new Set<string>();
  for (const tile of g.board.tiles) {
    ensure(
      tile &&
        tile.coord &&
        Number.isInteger(tile.coord.q) &&
        Number.isInteger(tile.coord.r),
      "保存されたゲーム状態が不正です",
    );
    tile.barrier ??= 0;
    tile.placed_turn ??= 0;
    ensure(
      dist(tile.coord) <= 5 && !found.has(key(tile.coord)),
      "保存されたゲーム状態が不正です",
    );
    found.add(key(tile.coord));

    ensure(
      tile.piece === null || isPieceKind(tile.piece),
      "保存されたゲーム状態が不正です",
    );
  }
  ensure(
    found.size === coords.length && coords.every((c) => found.has(key(c))),
    "保存されたゲーム状態が不正です",
  );
  for (const playerBoard of [
    g.player_boards.attacker,
    g.player_boards.defender,
  ]) {
    ensure(
      playerBoard.tiles.length === coords.length,
      "保存されたゲーム状態が不正です",
    );
    const playerCoords = new Set<string>();
    for (const tile of playerBoard.tiles) {
      ensure(
        tile &&
          tile.coord &&
          Number.isInteger(tile.coord.q) &&
          Number.isInteger(tile.coord.r) &&
          found.has(key(tile.coord)) &&
          !playerCoords.has(key(tile.coord)) &&
          (tile.piece === null || isPieceKind(tile.piece)),
        "保存されたゲーム状態が不正です",
      );
      playerCoords.add(key(tile.coord));
      tile.barrier ??= 0;
      tile.placed_turn ??= 0;
    }
    ensure(
      playerCoords.size === coords.length,
      "保存されたゲーム状態が不正です",
    );
  }
  return g;
}
