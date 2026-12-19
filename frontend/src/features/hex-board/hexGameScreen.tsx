import { useState } from "react";
import {
  coordKey,
  sameCoord,
  type ClientMessage,
  type Coord,
  type GameView,
  type PieceKind,
  type Side,
  type TileView,
} from "../../types/hexGame";
import { generateAllCoords, isOuterRing } from "./hexMath";
import { sendGameAction } from "../../services/hexGameApi";
import HexBoard from "./hexBoard";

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

const PHASE_LABEL: Record<GameView["phase"], string> = {
  AttackerStart: "攻撃側：最初の分散駒を外周に配置",
  BackupPlacement: "防衛側：バックアップ駒を外周以外に3個配置",
  InitialScan: "初期探知（最大3回）",
  Planning: "行動決定",
  Finished: "ゲーム終了",
};

interface HexGameScreenProps {
  roomId: string;
  playerToken: string;
  mySide: Side;
  game: GameView;
  onGameUpdate: (game: GameView) => void;
}

export default function HexGameScreen({
  roomId,
  playerToken,
  mySide,
  game,
  onGameUpdate,
}: HexGameScreenProps) {
  const [selectedPiece, setSelectedPiece] = useState<PieceKind | null>(null);
  const [selectedCoord, setSelectedCoord] = useState<Coord | null>(null);
  const [markers, setMarkers] = useState<Coord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  const toggleMarker = (coord: Coord) => {
    setMarkers((prev) =>
      prev.some((c) => sameCoord(c, coord))
        ? prev.filter((c) => !sameCoord(c, coord))
        : [...prev, coord],
    );
  };

  const handleTileLeftClick = (coord: Coord, tile: TileView) => {
    setSelectedCoord(coord);
    if (busy || game.waiting_for_opponent) return;

    if (game.phase === "AttackerStart" && mySide === "Attacker") {
      void runAction({ type: "start_attacker", coord });
      return;
    }

    if (game.phase === "BackupPlacement" && mySide === "Defender") {
      void runAction({ type: "place_backup", coord });
      return;
    }

    if (game.phase === "InitialScan") {
      if (game.my_scans_remaining > 0) {
        void runAction({ type: "scan", coord });
      }
      return;
    }

    if (game.phase === "Planning") {
      if (tile.can_cancel) {
        void runAction({ type: "cancel_place", coord });
        return;
      }
      // 駒を選んでいる間は左クリックで配置、選んでいないときはマーカー切り替え
      if (selectedPiece) {
        void runAction({ type: "place", kind: selectedPiece, coord });
      } else if (tile.piece === null) {
        toggleMarker(coord);
      }
    }
  };

  const handleTileRightClick = (coord: Coord) => {
    if (busy || game.waiting_for_opponent) return;
    if (game.phase === "Planning") {
      void runAction({ type: "toggle_flag", coord });
    }
  };

  const selectedTile = selectedCoord
    ? (game.board.tiles.find((t) => sameCoord(t.coord, selectedCoord)) ?? null)
    : null;

  const canTransform =
    game.phase === "Planning" &&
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
    if (game.phase !== "Planning" || !selectedPiece || game.my_placements_left <= 0) {
      return false;
    }
    const placementDistance = selectedPiece === "Trojan" ? 2 : 1;
    return ownPieceTiles.some((pieceTile) => {
      const dq = Math.abs(pieceTile.coord.q - coord.q);
      const dr = Math.abs(pieceTile.coord.r - coord.r);
      return (dq + dr + Math.abs(pieceTile.coord.q + pieceTile.coord.r - coord.q - coord.r)) / 2 <= placementDistance;
    });
  });

  const distance = (a: Coord, b: Coord) =>
    (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
  const activeSynergyCoords: Coord[] = [];
  if (mySide === "Defender") {
    for (const scrubber of game.board.tiles.filter((tile) => tile.piece === "DDoSScrubbing")) {
      const adjacentFirewalls = game.board.tiles.filter(
        (tile) => tile.piece === "FW" && distance(tile.coord, scrubber.coord) === 1,
      );
      if (adjacentFirewalls.length >= 2) {
        activeSynergyCoords.push(scrubber.coord, ...adjacentFirewalls.map((tile) => tile.coord));
        activeSynergyCoords.push(...game.board.tiles
          .filter((tile) => tile.piece && distance(tile.coord, scrubber.coord) === 1)
          .map((tile) => tile.coord));
      }
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "16px",
        background: "#0f172a",
        color: "#f8fafc",
      }}
    >
      <div
        style={{
          maxWidth: "1100px",
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "1fr 300px",
          gap: "16px",
          alignItems: "start",
        }}
      >
        <section>
          <div style={{ marginBottom: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "20px" }}>
              ROOM {roomId} / {mySide === "Attacker" ? "攻撃側" : "防衛側"}
            </h2>
            <p style={{ margin: "4px 0 0", color: "#94a3b8" }}>
              {PHASE_LABEL[game.phase]}
            </p>
          </div>

          <HexBoard
            board={game.board}
            selectedCoord={selectedCoord}
            highlightedCoords={placementCandidates}
            synergyCoords={activeSynergyCoords}
            myFlags={game.my_flags}
            markers={markers}
            scanRecords={game.my_scan_records}
            onTileLeftClick={handleTileLeftClick}
            onTileRightClick={handleTileRightClick}
          />
        </section>

        <aside
          style={{
            background: "#1e293b",
            borderRadius: "8px",
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div>
            <strong>ターン:</strong> {game.turn} / 15
            <br />
            <strong>核サーバー攻撃回数:</strong> {game.core_hits} / 3
            <br />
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

          {selectedPiece === "Trojan" && (
            <p style={{ color: "#fca5a5", margin: 0, fontSize: "12px" }}>
              赤く光るマスは、自分の駒から2マス先のトロイの木馬配置候補です。
            </p>
          )}
          {activeSynergyCoords.length > 0 && (
            <p style={{ color: "#67e8f9", margin: 0, fontSize: "12px" }}>
              水色で囲まれたスクラビングとFWの組み合わせがシナジーを形成し、周囲の味方にバリアを付与します。
            </p>
          )}

          {game.waiting_for_opponent && (
            <p style={{ color: "#facc15", margin: 0 }}>
              相手の確定を待っています…
            </p>
          )}

          {game.phase === "Planning" && (
            <div
              style={{ display: "flex", flexDirection: "column", gap: "8px" }}
            >
              <span style={{ color: "#cbd5e1", fontSize: "12px" }}>
                確定前は自分の仮置き駒を再クリックすると取り消せます
              </span>
              <strong style={{ fontSize: "14px" }}>配置する駒</strong>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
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
                  マーカー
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
                      padding: "6px 10px",
                      background:
                        selectedPiece === option.kind ? "#f97316" : "#334155",
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: "pointer",
                    }}
                  >
                    {option.label} (
                    {option.kind === "DDoS"
                      ? `${game.my_kinds_placed_total.DDoS ?? 0}/3`
                      : option.kind === "FW"
                        ? `${game.my_kinds_placed_total.FW ?? 0}/5`
                        : option.kind === "DDoSScrubbing"
                          ? `${game.my_kinds_placed_total.DDoSScrubbing ?? 0}/2`
                          : (pieceCounts[option.kind] ?? 0)}
                    )
                  </button>
                ))}
              </div>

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
                  匿名駒を分散駒に変化
                </button>
              )}
            </div>
          )}

          {(game.phase === "InitialScan" || game.phase === "Planning") && (
            <button
              type="button"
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
              {game.phase === "InitialScan"
                ? "初期探知を終える"
                : "行動を確定する"}
            </button>
          )}

          {error && (
            <p role="alert" style={{ color: "#f87171", margin: 0 }}>
              {error}
            </p>
          )}

          <div style={{ borderTop: "1px solid #334155", paddingTop: "8px" }}>
            <strong style={{ fontSize: "14px" }}>探知履歴</strong>
            {game.my_scan_records.length === 0 ? (
              <p
                style={{
                  color: "#94a3b8",
                  fontSize: "13px",
                  margin: "4px 0 0",
                }}
              >
                まだありません
              </p>
            ) : (
              <ul
                style={{
                  margin: "4px 0 0",
                  paddingLeft: "18px",
                  fontSize: "13px",
                }}
              >
                {game.my_scan_records.map((rec, i) => (
                  <li key={`${rec.turn}-${coordKey(rec.result.center)}-${i}`}>
                    T{rec.turn} ({rec.result.center.q}, {rec.result.center.r}) →{" "}
                    {rec.result.count}個
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
