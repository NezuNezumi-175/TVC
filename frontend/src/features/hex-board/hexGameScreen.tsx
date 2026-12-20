import { useEffect, useRef, useState } from "react";
import {
  sameCoord,
  type ClientMessage,
  type Coord,
  type AttackEvent,
  type GameView,
  type PieceKind,
  type Side,
  type TileView,
} from "../../types/hexGame";
import { generateAllCoords, isOuterRing } from "./hexMath";
import { sendGameAction } from "../../services/hexGameApi";
import HexBoard from "./hexBoard";
import "./attackCutIn.css";
import "./hexGameScreen.css";
import "./gameQuickGuide.css";

const CUTIN_SPRITES = import.meta.glob("../../assets/attack-cutin-sprites/*.webp", {
  eager: true,
  import: "default",
  query: "?url",
}) as Record<string, string>;

const cutInSprite = (name: string) =>
  CUTIN_SPRITES[`../../assets/attack-cutin-sprites/${name}.webp`];

function barrierSpritePiece(kind: PieceKind | undefined): string {
  if (kind === "FW" || kind === "DDoSScrubbing" || kind === "Backup" || kind === "Secure") return kind;
  return "Secure";
}

function cutInFrames(event: AttackEvent, source: PieceKind): string[] {
  if (event.outcome === "barrier" || event.outcome === "blocked") {
    const barrier = barrierSpritePiece(event.barrier_piece ?? event.target_piece);
    return [`${barrier}-barrier-hit`, `${barrier}-barrier-break`];
  }
  if (event.outcome === "miss" || event.outcome === "friendly") {
    return ["miss-start", "miss-impact", "miss-clear"];
  }
  return [`${source}-flight`, `${source}-impact`];
}

const PIECE_OPTIONS: Record<Side, { kind: PieceKind; label: string }[]> = {
  Attacker: [
    { kind: "Distributed", label: "ワーム" },
    { kind: "Anonymous", label: "スパイウェア" },
    { kind: "Attack", label: "ランサムウェア" },
    { kind: "DDoS", label: "DDoS" },
    { kind: "Trojan", label: "トロイの木馬" },
  ],
  Defender: [
    { kind: "Vpn", label: "EDR" },
    { kind: "FW", label: "FW" },
    { kind: "DDoSScrubbing", label: "DDoSスクラビング" },
    { kind: "Secure", label: "通信解析" },
    { kind: "AntiVirus", label: "逆探知" },
  ],
};

const PIECE_DETAILS: Record<PieceKind, { motif: string; description: string; effect: string; color: string }> = {
  Distributed: { motif: "🪱", description: "ネットワーク内で自分自身を広げるタイプのマルウェアです。", effect: "隣接する空きマスに自陣の駒を配置する足場になります。攻撃回数は増えません。", color: "#f97316" },
  Anonymous: { motif: "🕵️", description: "正体を隠して活動するスパイウェアです。", effect: "防衛側の探知を1回すり抜けます。攻撃側は後からワームに変えられます。", color: "#a855f7" },
  Attack: { motif: "🔒", description: "ファイルを使えなくして身代金を要求するランサムウェアです。", effect: "1個につき攻撃回数が1増えます。", color: "#ef4444" },
  DDoS: { motif: "🌐", description: "大量の通信を送り、サービスを使いにくくする攻撃です。", effect: "1個につき攻撃回数が2増えます。1ターン1個、ゲーム中3個までです。", color: "#dc2626" },
  Trojan: { motif: "🐴", description: "安全なソフトに見せかけて侵入するトロイの木馬です。", effect: "自陣の駒から2マス以内に配置できます。隣にランサムウェアが4個あると攻撃回数が4増えます。", color: "#b91c1c" },
  Vpn: { motif: "🛡️", description: "EDRは端末の不審な動きを見つけるための仕組みです。", effect: "防衛側の駒として盤面に配置できます。隣接する空きマスへの配置の足場になります。", color: "#0ea5e9" },
  FW: { motif: "🧱", description: "ファイアウォールは通信を監視し、不審な通信を防ぎます。", effect: "配置時、隣接する味方駒にバリアを1付与します。", color: "#64748b" },
  DDoSScrubbing: { motif: "🧹", description: "大量の通信から攻撃データを取り除く仕組みです。", effect: "配置時に隣接するランサムウェアとDDoSを破壊します。隣にFWが2個以上あると、周囲の味方に強いバリアを付与します。", color: "#14b8a6" },
  Secure: { motif: "🔎", description: "通信内容を調べ、ネットワークの状況を確認します。", effect: "毎ターン、自動で周囲を探知します。探知数は駒の左上に表示されます。", color: "#06b6d4" },
  AntiVirus: { motif: "🛡️", description: "ウイルスなどの不正なプログラムを見つけて対処するソフトです。", effect: "1個につき防衛側の攻撃回数が1増えます。", color: "#10b981" },
  Backup: { motif: "💾", description: "データを別に保存して、障害や攻撃に備える仕組みです。", effect: "1個でも残っている間、核サーバーへの攻撃を防ぎます。", color: "#eab308" },
};

const CUTIN_PIECE_LABEL: Record<PieceKind, string> = {
  Distributed: "分散駒",
  Anonymous: "匿名駒",
  Attack: "攻撃駒",
  DDoS: "DDoS駒",
  Trojan: "トロイの木馬",
  Vpn: "VPN駒",
  FW: "FW駒",
  DDoSScrubbing: "DDoSスクラビング",
  Secure: "通信解析駒",
  AntiVirus: "アンチウイルス駒",
  Backup: "バックアップ駒",
};

function PieceMotif({ kind }: { kind: PieceKind }) {
  const detail = PIECE_DETAILS[kind];
  return (
    <svg viewBox="0 0 80 80" role="img" aria-label={`${PIECE_OPTIONS.Attacker.find((piece) => piece.kind === kind)?.label ?? PIECE_OPTIONS.Defender.find((piece) => piece.kind === kind)?.label ?? "バックアップ駒"}のイメージ`} style={{ width: 68, height: 68, flex: "0 0 68px" }}>
      <defs>
        <radialGradient id={`motif-${kind}`} cx="35%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
          <stop offset="100%" stopColor={detail.color} stopOpacity="0.2" />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r="37" fill="#0f172a" stroke={detail.color} strokeWidth="2" />
      <circle cx="40" cy="40" r="33" fill={`url(#motif-${kind})`} />
      <text x="40" y="43" textAnchor="middle" dominantBaseline="middle" fontSize="34">{detail.motif}</text>
    </svg>
  );
}

const PHASE_LABEL: Record<GameView["phase"], string> = {
  AttackerStart: "攻撃側：最初の分散駒を外周に配置",
  BackupPlacement: "防衛側：バックアップ駒を外周以外に3個配置",
  Scan: "探知フェーズ",
  Placement: "駒フェーズ",
  Flagging: "フラッグフェーズ",
  Attack: "攻撃フェーズ",
  Finished: "ゲーム終了",
};
const TURN_PHASES: GameView["phase"][] = ["Scan", "Placement", "Flagging", "Attack"];

const SYNERGY_CARDS: Record<Side, { name: string; pieces: PieceKind[]; example: string; context: string; effect: string; condition: string; source: string }[]> = {
  Attacker: [
    { name: "侵入から暗号化へ", pieces: ["Anonymous", "Trojan", "Attack"], example: "Colonial Pipeline事件（2021）", context: "DarkSideランサムウェアによるパイプライン事業者の侵害を参考にした構成です。", effect: "攻撃回数が2回増加します。", condition: "スパイウェア・トロイの木馬・ランサムウェアを一直線に並べます。", source: "https://www.fbi.gov/news/press-releases/fbi-statement-on-compromise-of-colonial-pipeline-networks" },
    { name: "ワーム拡散と暗号化", pieces: ["Distributed", "Attack", "Trojan"], example: "WannaCry事件（2017）", context: "SMBの脆弱性を悪用し、ワームとして拡散しながらファイルを暗号化した事例を参考にしています。", effect: "攻撃回数が2回増加します。", condition: "ワーム・ランサムウェア・トロイの木馬を一直線に並べます。", source: "https://www.cisa.gov/sites/default/files/FactSheets/NCCIC%20ICS_FactSheet_WannaCry_Ransomware_S508C.pdf" },
    { name: "侵入経路から影響拡大", pieces: ["Distributed", "Trojan", "Attack", "DDoS"], example: "SolarWinds Orion侵害（2020）", context: "改ざんされたソフトウェア更新を起点とするサプライチェーン侵害と、その後の標的型活動を参考にしています。", effect: "攻撃回数が3回増加します。", condition: "ワーム・トロイの木馬・ランサムウェア・DDoSを順番に一直線に並べます。", source: "https://www.cisa.gov/news-events/cybersecurity-advisories/aa20-352a" },
  ],
  Defender: [
    { name: "ゼロトラスト検証", pieces: ["Vpn", "Secure", "AntiVirus"], example: "ゼロトラスト・アーキテクチャ", context: "接続元を信頼せず、アクセスごとに検証し、端末の状態も確認する考え方です。", effect: "通信解析駒の周囲にバリアを1付与します。", condition: "EDR・通信解析・逆探知を一直線に並べます。", source: "https://www.cisa.gov/sites/default/files/2023-04/zero_trust_maturity_model_v2_508.pdf" },
    { name: "ネットワーク分割", pieces: ["FW", "Secure", "FW"], example: "ネットワークセグメンテーション", context: "ネットワークを分けて通信を制御し、侵入後の横展開を抑える対策です。", effect: "中央の通信解析駒の周囲にバリアを1付与します。", condition: "通信解析駒を挟んで両側にFWを一直線に置きます。", source: "https://www.cisa.gov/sites/default/files/publications/AA22-040A_2021_Trends_Show_Increased_Globalized_Threat_of_Ransomware_508.pdf" },
    { name: "多層防御と復旧", pieces: ["Backup", "Vpn", "Secure", "AntiVirus"], example: "CISAのランサムウェア対策ガイダンス", context: "ネットワーク分割、端末監視、オフラインバックアップを組み合わせる多層防御を参考にしています。", effect: "通信解析駒の周囲にバリアを2付与します。", condition: "バックアップ・EDR・通信解析・逆探知を順番に一直線に並べます。", source: "https://www.cisa.gov/sites/default/files/publications/CISA_MS-ISAC_Ransomware%20Guide_S508C.pdf" },
  ],
};

const SYNERGY_DIRECTIONS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const;
function hasSynergyLine(board: GameView["board"], pieces: PieceKind[]) {
  return board.tiles.some((start) => start.piece === pieces[0] && SYNERGY_DIRECTIONS.some(([dq, dr]) =>
    pieces.every((piece, index) => board.tiles.some((tile) =>
      tile.piece === piece && tile.coord.q === start.coord.q + dq * index && tile.coord.r === start.coord.r + dr * index,
    )),
  ));
}

interface HexGameScreenProps {
  roomId: string;
  playerToken: string;
  mySide: Side;
  game: GameView;
  onGameUpdate: (game: GameView) => void;
  onOpenCompany: () => void;
}

export default function HexGameScreen({
  roomId,
  playerToken,
  mySide,
  game,
  onGameUpdate,
  onOpenCompany,
}: HexGameScreenProps) {
  const [selectedPiece, setSelectedPiece] = useState<PieceKind | null>(null);
  const [synergyOpen, setSynergyOpen] = useState(false);
  const [selectedCoord, setSelectedCoord] = useState<Coord | null>(null);
  const [markers, setMarkers] = useState<Coord[]>([]);
  const [markerMode, setMarkerMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [turnToast, setTurnToast] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!guideOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGuideOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [guideOpen]);
  const previousTurn = useRef(game.turn);
  const previousPhase = useRef(game.phase);
  const attackPhaseStartedAt = useRef<number | null>(null);
  const autoAdvancedTurn = useRef<string | null>(null);
  const [cutInEvents, setCutInEvents] = useState<AttackEvent[]>([]);

  useEffect(() => {
    const enteredAttackPhase = previousPhase.current === "Flagging" && game.phase === "Attack";
    previousPhase.current = game.phase;
    if (game.phase !== "Attack") {
      attackPhaseStartedAt.current = null;
      autoAdvancedTurn.current = null;
      return;
    }
    if (enteredAttackPhase || attackPhaseStartedAt.current === null) {
      attackPhaseStartedAt.current = Date.now();
    }
    if (!enteredAttackPhase) return;

    const resolvedEvents = game.attack_events.filter((event) => event.outcome);
    if (resolvedEvents.length === 0) return;

    setCutInEvents(resolvedEvents);
    const timer = window.setTimeout(() => setCutInEvents([]), 1500);
    return () => window.clearTimeout(timer);
  }, [game.phase]);

  useEffect(() => {
    if (previousTurn.current !== game.turn) {
      previousTurn.current = game.turn;
      setTurnToast(`${game.turn}ターン目`);
      const timer = window.setTimeout(() => setTurnToast(""), 1000);
      return () => window.clearTimeout(timer);
    }
  }, [game.turn]);

  const runAction = async (message: ClientMessage) => {
    try {
      setBusy(true);
      setError("");
      const updated = await sendGameAction(roomId, playerToken, message);
      onGameUpdate(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作に失敗しました");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (game.phase !== "Attack") return;
    if (game.waiting_for_opponent || busy) return;

    const turnKey = `${roomId}:${game.turn}`;
    if (autoAdvancedTurn.current === turnKey) return;

    const hasAttackResult = game.attack_events.some((event) => event.outcome);
    const animationDuration = hasAttackResult ? 4000 : 0;
    const deadline = (attackPhaseStartedAt.current ?? Date.now()) + animationDuration;
    const delay = Math.max(0, deadline - Date.now());
    const timer = window.setTimeout(() => {
      if (autoAdvancedTurn.current === turnKey) return;
      autoAdvancedTurn.current = turnKey;
      void runAction({ type: "confirm" });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [game.phase, game.turn, game.waiting_for_opponent, game.attack_events.length, busy, roomId]);

  const toggleMarker = (coord: Coord) => {
    setMarkers((prev) =>
      prev.some((c) => sameCoord(c, coord))
        ? prev.filter((c) => !sameCoord(c, coord))
        : [...prev, coord],
    );
  };

  const handleTileLeftClick = (coord: Coord, tile: TileView) => {
    setSelectedCoord(coord);
    if (busy) return;
    if (markerMode) {
      toggleMarker(coord);
      return;
    }
    if (game.waiting_for_opponent) return;

    if (game.phase === "AttackerStart" && mySide === "Attacker") {
      void runAction({ type: "start_attacker", coord });
      return;
    }

    if (game.phase === "BackupPlacement" && mySide === "Defender") {
      void runAction({ type: "place_backup", coord });
      return;
    }

    if (game.phase === "Scan") {
      if (game.my_scans_remaining > 0) {
        void runAction({ type: "scan", coord });
      }
      return;
    }

    if (game.phase === "Placement") {
      if (tile.can_cancel) {
        void runAction({ type: "cancel_place", coord });
        return;
      }
      // 駒を選んでいる間は左クリックで配置する。
      if (selectedPiece) {
        void runAction({ type: "place", kind: selectedPiece, coord });
      } else if (tile.piece === null) {
        toggleMarker(coord);
      }
    }
  };

  const handleTileRightClick = (coord: Coord) => {
    if (busy || game.waiting_for_opponent) return;
    if (game.phase === "Flagging") {
      void runAction({ type: "toggle_flag", coord });
    }
  };

  const selectedTile = selectedCoord
    ? (game.board.tiles.find((t) => sameCoord(t.coord, selectedCoord)) ?? null)
    : null;

  const canTransform =
    game.phase === "Placement" &&
    mySide === "Attacker" &&
    selectedTile?.piece === "Anonymous" &&
    !game.waiting_for_opponent;

  const pieceCounts = game.board.tiles.reduce<
    Partial<Record<PieceKind, number>>
  >((acc, tile) => {
    if (tile.piece) {
      acc[tile.piece] = (acc[tile.piece] ?? 0) + 1;
    }
    return acc;
  }, {});

  // 表示上で確認できる条件だけを使った配置候補。
  // 相手の駒は隠されているため、占有状態の最終判定はサーバーが行う。
  const ownPieceTiles = game.board.tiles.filter(
    (tile) => tile.piece && (mySide === "Attacker"
      ? ["Distributed", "Anonymous", "Attack", "DDoS", "Trojan"].includes(tile.piece)
      : ["Vpn", "FW", "DDoSScrubbing", "Secure", "AntiVirus", "Backup"].includes(tile.piece)),
  );
  const placementCandidates = generateAllCoords().filter((coord) => {
    const tile = game.board.tiles.find((entry) => sameCoord(entry.coord, coord));
    if (!tile || tile.piece || tile.is_core || tile.immobile_turns > 0) return false;

    if (game.phase === "AttackerStart") {
      return mySide === "Attacker" && isOuterRing(coord);
    }
    if (game.phase === "BackupPlacement") {
      return mySide === "Defender" && !isOuterRing(coord);
    }
    if (game.phase !== "Placement" || !selectedPiece || game.my_placements_left <= 0) {
      return false;
    }
    const placementDistance = selectedPiece === "Trojan" ? 2 : 1;
    return ownPieceTiles.some((pieceTile) => {
      const dq = Math.abs(pieceTile.coord.q - coord.q);
      const dr = Math.abs(pieceTile.coord.r - coord.r);
      return (dq + dr + Math.abs(pieceTile.coord.q + pieceTile.coord.r - coord.q - coord.r)) / 2 <= placementDistance;
    });
  });

  const sideSynergies = SYNERGY_CARDS[mySide].map((synergy) => ({
    ...synergy,
    active: hasSynergyLine(game.board, synergy.pieces),
  }));
  const allMissed = cutInEvents.length > 0 && cutInEvents.every((event) => event.outcome === "miss");
  const allDestroyed = cutInEvents.length > 0 && cutInEvents.every((event) => event.outcome === "destroyed");
  const allCoreHits = cutInEvents.length > 0 && cutInEvents.every((event) => event.outcome === "core-hit");
  const allStopped = cutInEvents.length > 0 && cutInEvents.every((event) => ["barrier", "blocked"].includes(event.outcome ?? ""));
  const allFriendly = cutInEvents.length > 0 && cutInEvents.every((event) => event.outcome === "friendly");
  const cutInTitle = allMissed ? "攻撃ミス" : allStopped ? "防御成功" : allFriendly ? "攻撃阻止" : allDestroyed || allCoreHits ? "攻撃成功" : "攻撃結果";
  const cutInSubtitle = allMissed ? "攻撃は空振り" : allStopped ? "バリアが攻撃を受け止めた" : allFriendly ? "味方の駒が攻撃を止めた" : allDestroyed ? "駒を破壊" : allCoreHits ? "コアサーバーに命中" : "攻撃を解決";

  return (
    <main
      className="game-screen"
      style={{
        minHeight: "100vh",
        padding: "16px",
        background: "#0f172a",
        color: "#f8fafc",
      }}
    >
      {turnToast && (
        <div style={{ position: "fixed", inset: 0, zIndex: 20, display: "grid", placeItems: "center", background: "#020617aa", pointerEvents: "none" }}>
          <strong style={{ padding: "18px 28px", borderRadius: "14px", background: "#1e293b", color: "#f8fafc", fontSize: "32px", boxShadow: "0 8px 32px #0008" }}>{turnToast}</strong>
        </div>
      )}
      <div
        className="game-layout"
        style={{
          maxWidth: "1100px",
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "1fr 300px",
          gap: "16px",
          alignItems: "start",
        }}
      >
        <section className="game-board-column">
          <div className="game-header" style={{ marginBottom: "12px", display: "flex", alignItems: "center", gap: "14px" }}>
            <strong style={{ padding: "8px 12px", borderRadius: "8px", background: "#334155", whiteSpace: "nowrap" }}>
              {game.turn}ターン目
            </strong>
            <div>
            <h2 style={{ margin: 0, fontSize: "20px" }}>
              ROOM {roomId} / {mySide === "Attacker" ? "攻撃側" : "防衛側"}
            </h2>
            <p style={{ margin: "4px 0 0", color: "#94a3b8" }}>
              {PHASE_LABEL[game.phase]}
            </p>
            <div aria-label="ターン進行" style={{ display: "flex", gap: "5px", marginTop: "8px", flexWrap: "wrap" }}>
              {TURN_PHASES.map((phase, index) => (
                <span key={phase} style={{ padding: "4px 7px", borderRadius: "5px", fontSize: "11px", background: game.phase === phase ? "#0e7490" : "#1e293b", color: game.phase === phase ? "#ecfeff" : "#94a3b8", border: `1px solid ${game.phase === phase ? "#67e8f9" : "#334155"}` }}>
                  {index + 1}. {PHASE_LABEL[phase]}
                </span>
              ))}
            </div>
            </div>
            <button type="button" onClick={onOpenCompany} style={{ marginLeft: "auto", padding: "9px 12px", borderRadius: "8px", border: "1px solid #475569", background: "#1e293b", color: "#e2e8f0", cursor: "pointer", whiteSpace: "nowrap" }}>
              企業インフラ
            </button>
            <button type="button" className="game-guide-open" onClick={() => setGuideOpen(true)}>
              遊び方
            </button>
          </div>

          <HexBoard
            board={game.board}
            coreHits={game.core_hits}
            currentTurn={game.turn}
            attackEvents={game.phase === "Attack" ? game.attack_events : []}
            selectedCoord={selectedCoord}
            highlightedCoords={placementCandidates}
            synergyCoords={sideSynergies.filter((synergy) => synergy.active).flatMap((synergy) =>
              game.board.tiles.filter((tile) => synergy.pieces.includes(tile.piece as PieceKind)).map((tile) => tile.coord),
            )}
            myFlags={game.my_flags}
            markers={markers}
            scanRecords={game.my_scan_records}
            onTileLeftClick={handleTileLeftClick}
            onTileRightClick={handleTileRightClick}
          />
        </section>

        <aside
          className="game-side-panel"
          style={{
            background: "#1e293b",
            borderRadius: "8px",
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <button
            type="button"
            className="game-synergy-toggle"
            aria-expanded={synergyOpen}
            onClick={() => setSynergyOpen((open) => !open)}
          >
            シナジー効果 {synergyOpen ? "を閉じる ▲" : "を表示 ▼"}
            {sideSynergies.some((synergy) => synergy.active) && <span>発動中</span>}
          </button>
          {synergyOpen && <section className="game-synergy-panel" aria-label="シナジー効果">
            {([true, false] as const).map((active) => {
              const cards = sideSynergies.filter((synergy) => synergy.active === active);
              return <div key={String(active)} className={`game-synergy-group${active ? " is-active" : ""}`}>
                <h3>{active ? "発動シナジー効果" : "未発動シナジー効果"}</h3>
                {cards.length === 0 ? <p className="game-synergy-empty">該当するシナジーはありません。</p> : cards.map((synergy) => <article key={synergy.name} className="game-synergy-card">
                  <strong>{synergy.name}</strong>
                  <p className="game-synergy-example">現実の例：{synergy.example}</p>
                  <p>{synergy.context}</p>
                  <a href={synergy.source} target="_blank" rel="noreferrer">参考資料（公的機関）</a>
                  <p className="game-synergy-caveat">駒の組み合わせと数値効果は、現実の事例・対策をもとにしたゲーム用の簡略化です。</p>
                  <p><b>効果：</b>{synergy.effect}</p>
                  <p><b>駒の配置：</b>{synergy.pieces.map((piece) => PIECE_OPTIONS.Attacker.find((entry) => entry.kind === piece)?.label ?? PIECE_OPTIONS.Defender.find((entry) => entry.kind === piece)?.label ?? "バックアップ").join(" → ")}</p>
                  <p><b>条件：</b>{synergy.condition}{!active && "（盤面にこの並びが揃うと発動）"}</p>
                </article>)}
              </div>;
            })}
          </section>}
          <div>
            <strong>自分の攻撃回数:</strong> {game.my_attack_count}
            <br />
            <strong>残り配置数:</strong> {game.my_placements_left}
            <br />
            <strong>探知残り回数:</strong> {game.my_scans_remaining}
            {mySide === "Attacker" && (
              <>
                <br />
                <strong>トロイの木馬:</strong>{" "}
                {(game.my_next_available_turn.Trojan ?? 1) <= game.turn
                  ? "使用可能"
                  : `次に使えるのは${game.my_next_available_turn.Trojan}ターン目`}
              </>
            )}
            {mySide === "Defender" && (
              <>
                <br />
                <strong>バックアップ残数:</strong> {pieceCounts.Backup ?? 0}
              </>
            )}
          </div>

          <button
            type="button"
            aria-pressed={markerMode}
            onClick={() => setMarkerMode((enabled) => !enabled)}
            style={{ padding: "8px", background: markerMode ? "#65a30d" : "#334155", color: "#fff", border: "1px solid #84cc16", borderRadius: "4px", cursor: "pointer" }}
          >
            {markerMode ? "● マーカーモード中（クリックで記録）" : "● マーカーを使う"}
          </button>

          {selectedPiece === "Trojan" && (
            <p style={{ color: "#fca5a5", margin: 0, fontSize: "12px" }}>
              赤く光るマスは、自分の駒から2マス先のトロイの木馬配置候補です。
            </p>
          )}
          {game.waiting_for_opponent && (
            <p style={{ color: "#facc15", margin: 0 }}>
              相手の確定を待っています…
            </p>
          )}

          {game.phase === "Scan" && <p style={{ color: "#cbd5e1", margin: 0 }}>1ターンに最大3回探知できます（残り {game.my_scans_remaining} 回）。</p>}
          {game.phase === "Flagging" && <p style={{ color: "#cbd5e1", margin: 0 }}>攻撃先にしたいタイルを右クリックしてフラッグを立てます。</p>}
          {game.phase === "Attack" && <p style={{ color: "#fca5a5", margin: 0 }}>攻撃結果は4秒後に自動確認します。攻撃がなければすぐ次のターンへ進みます。ボタンで今すぐ進むこともできます。</p>}
          {game.phase === "AttackerStart" && mySide === "Attacker" && (
            <div style={{ display: "flex", gap: "10px", alignItems: "center", padding: "10px", borderRadius: "8px", background: "#0f172a", border: "1px solid #f97316" }}>
              <PieceMotif kind="Distributed" />
              <div><strong>ワーム</strong><p style={{ color: "#cbd5e1", fontSize: "12px", margin: "4px 0" }}>{PIECE_DETAILS.Distributed.description}</p><p style={{ color: "#e2e8f0", fontSize: "12px", margin: 0 }}>効果：{PIECE_DETAILS.Distributed.effect}</p></div>
            </div>
          )}
          {game.phase === "BackupPlacement" && mySide === "Defender" && (
            <div style={{ display: "flex", gap: "10px", alignItems: "center", padding: "10px", borderRadius: "8px", background: "#0f172a", border: "1px solid #eab308" }}>
              <PieceMotif kind="Backup" />
              <div><strong>バックアップ駒</strong><p style={{ color: "#cbd5e1", fontSize: "12px", margin: "4px 0" }}>{PIECE_DETAILS.Backup.description}</p><p style={{ color: "#e2e8f0", fontSize: "12px", margin: 0 }}>効果：{PIECE_DETAILS.Backup.effect}</p></div>
            </div>
          )}
          {game.phase === "Placement" && (
            <div className="game-placement-controls" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <span style={{ color: "#cbd5e1", fontSize: "12px" }}>
                確定前は自分の仮置き駒を再クリックすると取り消せます
              </span>
              <details className="game-piece-picker">
                <summary>配置する駒を選ぶ{selectedPiece ? `：${PIECE_DETAILS[selectedPiece].motif} ${PIECE_OPTIONS[mySide].find((piece) => piece.kind === selectedPiece)?.label ?? selectedPiece}` : ""}</summary>
                <div className="game-piece-options" style={{ display: "grid", gridTemplateColumns: "1fr", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setSelectedPiece(null)}
                  style={{
                    padding: "6px 10px",
                    background: selectedPiece === null ? "#38bdf8" : "#334155",
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  選択解除
                </button>
                {PIECE_OPTIONS[mySide].map((option) => (
                  <button
                    key={option.kind}
                    type="button"
                    disabled={
                      busy ||
                      game.waiting_for_opponent ||
                      (option.kind === "Trojan" &&
                        (game.my_next_available_turn.Trojan ?? 1) > game.turn) ||
                      (option.kind === "FW" &&
                        (game.my_kinds_placed_total.FW ?? 0) >= 5) ||
                      (option.kind === "DDoSScrubbing" &&
                        (game.my_kinds_placed_total.DDoSScrubbing ?? 0) >= 2)
                    }
                    onClick={() => setSelectedPiece(option.kind)}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "10px",
                      padding: "10px",
                      textAlign: "left",
                      background: selectedPiece === option.kind ? "#3b2b1e" : "#0f172a",
                      color: "#fff",
                      border: `1px solid ${selectedPiece === option.kind ? PIECE_DETAILS[option.kind].color : "#475569"}`,
                      borderRadius: "8px",
                      cursor: "pointer",
                    }}
                  >
                    <PieceMotif kind={option.kind} />
                    <span style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                      <strong style={{ fontSize: "14px" }}>{option.label}</strong>
                      <span style={{ color: "#cbd5e1", fontSize: "12px", lineHeight: 1.4 }}>{PIECE_DETAILS[option.kind].description}</span>
                      <span style={{ color: "#e2e8f0", fontSize: "12px", lineHeight: 1.4 }}><b style={{ color: PIECE_DETAILS[option.kind].color }}>効果：</b>{PIECE_DETAILS[option.kind].effect}</span>
                      <span style={{ color: "#94a3b8", fontSize: "11px" }}>配置数: {option.kind === "DDoS"
                        ? `${game.my_kinds_placed_total.DDoS ?? 0}/3`
                        : option.kind === "FW"
                          ? `${game.my_kinds_placed_total.FW ?? 0}/5`
                          : option.kind === "DDoSScrubbing"
                            ? `${game.my_kinds_placed_total.DDoSScrubbing ?? 0}/2`
                            : (pieceCounts[option.kind] ?? 0)}</span>
                    </span>
                  </button>
                ))}
                </div>
              </details>

              {canTransform && selectedCoord && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction({ type: "transform", coord: selectedCoord })
                  }
                  style={{
                    padding: "8px",
                    background: "#a855f7",
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  スパイウェアをワームに変化
                </button>
              )}
            </div>
          )}

          {game.phase !== "Finished" && (
            <button
              type="button"
              className="game-confirm-button"
              disabled={busy || game.waiting_for_opponent}
              onClick={() => void runAction({ type: "confirm" })}
              style={{
                padding: "10px",
                background: "#22c55e",
                color: "#0f172a",
                fontWeight: "bold",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
              }}
            >
              {game.phase === "Scan" ? "探知を終えて駒フェーズへ" :
                game.phase === "Placement" ? "駒フェーズを終えてフラッグへ" :
                  game.phase === "Flagging" ? "フラッグを確定して攻撃" : "今すぐ次のターンへ"}
            </button>
          )}

          {error && (
            <p role="alert" style={{ color: "#f87171", margin: 0 }}>
              {error}
            </p>
          )}

        </aside>
      </div>
      {cutInEvents.length > 0 && (
        <div className="attack-cutin-backdrop" role="status" aria-live="assertive">
          <div className="attack-cutin-panel">
            <div className="attack-cutin-heading">
              <span>{cutInTitle}</span>
              <strong>{cutInSubtitle}</strong>
            </div>
            <div className="attack-cutin-events">
              {cutInEvents.map((event, index) => {
                const source = event.source_piece ?? (event.side === "Attacker" ? "Attack" : "AntiVirus");
                const outcome = event.outcome ?? "miss";
                const target = outcome === "destroyed"
                  ? event.destroyed_piece
                  : outcome === "barrier" || outcome === "blocked"
                    ? event.barrier_piece ?? event.target_piece
                    : outcome === "friendly"
                      ? event.target_piece
                      : undefined;
                const outcomeLabel = {
                  destroyed: "駒を破壊",
                  barrier: "バリアで防御",
                  miss: "攻撃ミス",
                  "core-hit": "コアに命中",
                  blocked: "バックアップ防御",
                  friendly: "味方駒で阻止",
                }[outcome];
                const frames = cutInFrames(event, source);
                return (
                  <div className={`attack-cutin-event attack-cutin-${event.side.toLowerCase()} attack-cutin-result-${outcome}`} key={`${event.side}-${event.coord.q}-${event.coord.r}-${index}`}>
                    <span className="attack-cutin-result-label">{outcomeLabel}</span>
                    <div className={`attack-cutin-scene attack-cutin-scene-${outcome}`}>
                      <div className="attack-cutin-art-board" aria-hidden="true">
                        {frames.map((frame) => (
                          <img
                            key={frame}
                            className={`attack-cutin-art-frame attack-cutin-frame-${frame.toLowerCase()}`}
                            src={cutInSprite(frame)}
                            alt=""
                          />
                        ))}
                      </div>
                      <div className="attack-cutin-scene-caption">
                        <span style={{ color: PIECE_DETAILS[source].color }}>{CUTIN_PIECE_LABEL[source]}</span>
                        <b aria-hidden="true">→</b>
                        <strong>{target ? CUTIN_PIECE_LABEL[target] : outcome === "core-hit" ? "コアサーバー" : outcome === "miss" ? "空マス" : outcomeLabel}</strong>
                        <small>HEX {event.coord.q},{event.coord.r}</small>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {guideOpen && (
        <div className="game-guide-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setGuideOpen(false); }}>
          <section className="game-guide-dialog" role="dialog" aria-modal="true" aria-labelledby="game-guide-title">
            <header className="game-guide-header">
              <div><span>QUICK REFERENCE</span><h2 id="game-guide-title">対戦中の遊び方</h2></div>
              <button type="button" className="game-guide-close" aria-label="遊び方を閉じる" onClick={() => setGuideOpen(false)}>×</button>
            </header>
            <p className="game-guide-current">現在：{game.turn}ターン目 / {PHASE_LABEL[game.phase]}</p>
            <div className="game-guide-flow" aria-label="1ターンの流れ">
              {[
                ["01", "探知", "相手の駒を探す"],
                ["02", "駒を配置", "駒を選んでマスへ"],
                ["03", "旗を設置", "攻撃先を右クリック"],
                ["04", "行動を確定", "両者確定後に解決"],
              ].map(([number, title, detail], index) => (
                <div className={`game-guide-step${TURN_PHASES[index] === game.phase ? " is-current" : ""}`} key={number}>
                  <span>{number}</span><b>{title}</b><small>{detail}</small>
                  {index < 3 && <i aria-hidden="true">→</i>}
                </div>
              ))}
            </div>
            <div className="game-guide-columns">
              <article className="game-guide-side game-guide-attacker"><span>CRACKER</span><h3>クラッカー側</h3><p>攻撃駒を配置し、相手の駒やコアサーバーに旗を立てます。</p><strong>コアに3回攻撃を成功させると勝利</strong></article>
              <article className="game-guide-side game-guide-company"><span>COMPANY</span><h3>カンパニー側</h3><p>バックアップや防御駒を配置し、探知と旗で攻撃を防ぎます。</p><strong>コアを守って15ターン耐えると勝利</strong></article>
            </div>
            <p className="game-guide-note">駒の配置や旗は、画面右側の案内を見ながら操作できます。相手の行動を待つ間は「行動を確定」できません。</p>
          </section>
        </div>
      )}
    </main>
  );
}
