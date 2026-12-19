import { useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  applyGameMessage,
  gameView,
  newGame,
} from "../../../../worker/src/game";
import type { Coord, Game, Side } from "../../../../worker/src/game";
import { PIECES } from "../../../../worker/src/pieces";
import type { PieceKind } from "../../types/hexGame";
import HexBoard from "../../features/hex-board/hexBoard";
import { generateAllCoords } from "../../features/hex-board/hexMath";
import "./TutorialPage.css";

const DEFAULT_ATTACKER: Coord = { q: 5, r: 0 };
const DEFAULT_BACKUPS: Coord[] = [
  { q: -2, r: 0 },
  { q: 2, r: 0 },
  { q: 0, r: -2 },
];
const CRACKER_PIECES: PieceKind[] = ["Attack", "DDoS", "Anonymous", "Trojan"];
const COMPANY_PIECES: PieceKind[] = [
  "Vpn",
  "FW",
  "DDoSScrubbing",
  "Secure",
  "AntiVirus",
];
const LABELS: Partial<Record<PieceKind, string>> = {
  Attack: "ランサムウェア",
  DDoS: "DDoS",
  Anonymous: "匿名駒",
  Trojan: "トロイの木馬",
  Vpn: "VPN",
  FW: "FW",
  DDoSScrubbing: "DDoSスクラビング",
  Secure: "セキュア",
  AntiVirus: "アンチウイルス",
};

type PracticeState = { attackerCoord?: Coord; backups?: Coord[] };
type TurnReport = {
  turn: number;
  attackCount: number;
  coreHits: number;
  destroyed: number;
};

function setupGame(attackerCoord: Coord, backups: Coord[]): Game {
  const game = newGame();
  applyGameMessage(game, "Attacker", {
    type: "start_attacker",
    coord: attackerCoord,
  });
  for (const coord of backups)
    applyGameMessage(game, "Defender", { type: "place_backup", coord });
  // 初期探知は前のチュートリアルで体験済みとして、両陣営が確定して練習へ進む。
  applyGameMessage(game, "Attacker", { type: "confirm" });
  applyGameMessage(game, "Defender", { type: "confirm" });
  return game;
}

function distance(a: Coord, b: Coord) {
  return (
    (Math.abs(a.q - b.q) +
      Math.abs(a.r - b.r) +
      Math.abs(a.q + a.r - b.q - b.r)) /
    2
  );
}

export default function TutorialPracticePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const side: Side =
    searchParams.get("side") === "company" ? "Defender" : "Attacker";
  const state = (location.state ?? {}) as PracticeState;
  const attackerCoord = state.attackerCoord ?? DEFAULT_ATTACKER;
  const backups = state.backups ?? DEFAULT_BACKUPS;
  const [game, setGame] = useState(() => setupGame(attackerCoord, backups));
  const [selectedPiece, setSelectedPiece] = useState<PieceKind | null>(null);
  const [markers, setMarkers] = useState<Coord[]>([]);
  const [message, setMessage] = useState(
    "駒を選び、光ったマスに置きましょう。右クリックで攻撃先の旗を設定できます。",
  );
  const [reports, setReports] = useState<TurnReport[]>([]);
  const [finished, setFinished] = useState(false);
  const view = gameView(game, side);
  const isAttacker = side === "Attacker";
  const ownPieces = isAttacker ? CRACKER_PIECES : COMPANY_PIECES;
  const selectedSpec = selectedPiece ? PIECES[selectedPiece] : null;
  const highlightedCoords = useMemo(() => {
    if (!selectedPiece || !selectedSpec || view.my_placements_left < 1)
      return [];
    const perTurnCount = game.placed_kinds_this_turn[selectedPiece] ?? 0;
    const totalCount = game.placed_kinds_total[selectedPiece] ?? 0;
    if (
      selectedSpec.perTurnLimit !== undefined &&
      perTurnCount >= selectedSpec.perTurnLimit
    )
      return [];
    if (
      selectedSpec.gameLimit !== undefined &&
      totalCount >= selectedSpec.gameLimit
    )
      return [];
    const availableTurn =
      selectedSpec.cooldownTurns === undefined ||
      game.last_placed_turn[selectedPiece] === undefined
        ? 1
        : game.last_placed_turn[selectedPiece]! + selectedSpec.cooldownTurns;
    if (game.turn < availableTurn) return [];
    const reach = selectedSpec.range === "TwoAway" ? 2 : 1;
    const anchors = view.board.tiles
      .filter((tile) => tile.piece !== null)
      .map((tile) => tile.coord);
    return view.board.tiles
      .filter(
        (tile) =>
          !tile.is_core &&
          tile.immobile_turns === 0 &&
          !tile.piece &&
          anchors.some((anchor) => distance(anchor, tile.coord) <= reach),
      )
      .map((tile) => tile.coord);
  }, [
    game,
    selectedPiece,
    selectedSpec,
    view.board.tiles,
    view.my_placements_left,
  ]);

  const updateGame = (action: () => void) => {
    try {
      action();
      setGame({ ...game });
      setMessage("");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "その操作はできません。",
      );
    }
  };

  const toggleMarker = (coord: Coord) =>
    setMarkers((current) =>
      current.some((mark) => distance(mark, coord) === 0)
        ? current.filter((mark) => distance(mark, coord) !== 0)
        : [...current, coord],
    );

  const onLeftClick = (
    coord: Coord,
    tile: { can_cancel: boolean; piece: PieceKind | null },
  ) => {
    if (finished || view.waiting_for_opponent) return;
    if (tile.can_cancel) {
      updateGame(() =>
        applyGameMessage(game, side, { type: "cancel_place", coord }),
      );
      return;
    }
    if (selectedPiece) {
      updateGame(() =>
        applyGameMessage(game, side, {
          type: "place",
          kind: selectedPiece,
          coord,
        }),
      );
      return;
    }
    if (!tile.piece) toggleMarker(coord);
  };

  const onRightClick = (coord: Coord) => {
    if (finished || view.waiting_for_opponent) return;
    updateGame(() =>
      applyGameMessage(game, side, { type: "toggle_flag", coord }),
    );
  };

  const chooseOpponentMove = (opponent: Side): boolean => {
    const kind: PieceKind =
      opponent === "Attacker"
        ? game.turn === 1
          ? "Attack"
          : "DDoS"
        : game.turn === 1
          ? "FW"
          : "AntiVirus";
    const anchors = game.player_boards[
      opponent.toLowerCase() as "attacker" | "defender"
    ].tiles
      .filter((tile) => tile.piece && PIECES[tile.piece].side === opponent)
      .map((tile) => tile.coord);
    const opponentBoard =
      game.player_boards[opponent.toLowerCase() as "attacker" | "defender"];
    const userBoard =
      game.player_boards[side.toLowerCase() as "attacker" | "defender"];
    const target = generateAllCoords().find((coord) => {
      const tile = opponentBoard.tiles.find(
        (entry) => distance(entry.coord, coord) === 0,
      );
      const ownTile = userBoard.tiles.find(
        (entry) => distance(entry.coord, coord) === 0,
      );
      return (
        tile &&
        ownTile &&
        !tile.piece &&
        !ownTile.piece &&
        !tile.is_core &&
        tile.immobile_turns === 0 &&
        anchors.some(
          (anchor) =>
            distance(anchor, coord) <=
            (PIECES[kind].range === "TwoAway" ? 2 : 1),
        )
      );
    });
    if (!target) return false;
    applyGameMessage(game, opponent, { type: "place", kind, coord: target });
    const flagTarget =
      opponent === "Attacker"
        ? (game.board.tiles.find((tile) => tile.piece === "Backup")?.coord ?? {
            q: 0,
            r: 0,
          })
        : attackerCoord;
    applyGameMessage(game, opponent, {
      type: "toggle_flag",
      coord: flagTarget,
    });
    return true;
  };

  const confirmTurn = () => {
    if (view.waiting_for_opponent) return;
    const turn = game.turn;
    const beforeHits = game.core_hits;
    const beforeCount = gameView(game, side).my_attack_count;
    const beforePieces = game.board.tiles.filter(
      (tile) => tile.piece !== null,
    ).length;
    const piecesPlacedThisRound =
      game.placed_this_turn.attacker + game.placed_this_turn.defender;
    updateGame(() => {
      applyGameMessage(game, side, { type: "confirm" });
      const opponentPlaced = chooseOpponentMove(
        isAttacker ? "Defender" : "Attacker",
      );
      applyGameMessage(game, isAttacker ? "Defender" : "Attacker", {
        type: "confirm",
      });
      const afterPieces = game.board.tiles.filter(
        (tile) => tile.piece !== null,
      ).length;
      setReports((current) => [
        ...current,
        {
          turn,
          attackCount: beforeCount,
          coreHits: game.core_hits - beforeHits,
          destroyed: Math.max(
            0,
            beforePieces +
              piecesPlacedThisRound +
              Number(opponentPlaced) -
              afterPieces,
          ),
        },
      ]);
      setSelectedPiece(null);
      setMarkers([]);
    });
    if (turn >= 2 || game.phase === "Finished") setFinished(true);
    else
      setMessage(
        "1ターン目が終了しました。結果を確認して、2ターン目を進めましょう。",
      );
  };

  const currentLabel = isAttacker ? "クラッカー側" : "カンパニー側";

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button
          className="tutorial-back"
          type="button"
          onClick={() =>
            navigate(
              isAttacker
                ? "/tutorial/cracker/pieces"
                : "/tutorial/company/pieces",
              { state },
            )
          }
        >
          ← 駒の説明へ戻る
        </button>
        <div className="tutorial-mark" aria-label="TVC">
          T<span>V</span>C
        </div>
        <span className="tutorial-side-label">MATCH PRACTICE</span>
      </header>
      <section className="tutorial-content tutorial-practice-content">
        <p className="tutorial-eyebrow">{currentLabel} / 実戦形式の練習</p>
        <h1>
          {finished
            ? "2ターンの練習が終了しました"
            : `${game.turn}ターン目をプレイする`}
        </h1>
        <p className="tutorial-lead">
          駒を置き、必要なら旗を設定してから行動を確定します。相手の行動は確定後にまとめて反映されます。
        </p>
        {!finished ? (
          <>
            <div className="tutorial-practice-status">
              <span>
                攻撃回数 <b>{view.my_attack_count}</b>
              </span>
              <span>
                核への命中 <b>{game.core_hits} / 3</b>
              </span>
              <span>
                配置できる駒 <b>{view.my_placements_left} / 3</b>
              </span>
            </div>
            <div className="tutorial-practice-layout">
              <div className="tutorial-practice-board">
                <HexBoard
                  board={view.board}
                  highlightedCoords={highlightedCoords}
                  myFlags={view.my_flags}
                  markers={markers}
                  scanRecords={view.my_scan_records}
                  onTileLeftClick={onLeftClick}
                  onTileRightClick={onRightClick}
                />
                <p>
                  左クリック：駒を配置／マーカーを切替　・　右クリック：旗を切替
                </p>
              </div>
              <aside className="tutorial-placement-card tutorial-practice-card">
                <span className="tutorial-side-label">
                  {currentLabel}の行動
                </span>
                <h2>置く駒を選択</h2>
                <div className="tutorial-practice-pieces">
                  {ownPieces.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className={selectedPiece === kind ? "is-selected" : ""}
                      onClick={() =>
                        setSelectedPiece(selectedPiece === kind ? null : kind)
                      }
                    >
                      {LABELS[kind]}
                    </button>
                  ))}
                </div>
                <p>
                  {selectedPiece
                    ? `${LABELS[selectedPiece]}を選択中です。黄色く光るマスをクリックしてください。`
                    : "駒を置かずに旗やマーカーだけを設定することもできます。"}
                </p>
                <p>
                  攻撃先にしたいマスを右クリックすると旗を置けます。確定後は取り消せません。
                </p>
                {message && (
                  <p className="tutorial-practice-message" role="status">
                    {message}
                  </p>
                )}
                {view.waiting_for_opponent ? (
                  <p className="tutorial-practice-message">
                    相手の行動を待っています。
                  </p>
                ) : (
                  <button
                    className="tutorial-next-piece"
                    type="button"
                    onClick={confirmTurn}
                  >
                    行動を確定する <span aria-hidden="true">→</span>
                  </button>
                )}
              </aside>
            </div>
          </>
        ) : (
          <div className="tutorial-practice-complete">
            <h2>練習結果</h2>
            {reports.map((report) => (
              <p key={report.turn}>
                {report.turn}ターン目：攻撃回数 {report.attackCount}、核への命中
                +{report.coreHits}、破壊された駒 {report.destroyed}
              </p>
            ))}
            <p>配置から行動確定、攻撃結果の反映までを体験しました。</p>
            <button
              className="tutorial-next-piece"
              type="button"
              onClick={() => navigate("/")}
            >
              ホームに戻る <span aria-hidden="true">→</span>
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
