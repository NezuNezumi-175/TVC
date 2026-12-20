import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { applyGameMessage, gameView, newGame } from '../../../../game-worker/src/game'
import type { Coord, Game, Side } from '../../../../game-worker/src/game'
import { PIECES } from '../../../../game-worker/src/pieces'
import HexBoard from '../../features/hex-board/hexBoard'
import type { PieceKind } from '../../types/hexGame'
import { generateAllCoords } from '../../features/hex-board/hexMath'
import './TutorialPage.css'

const DEFAULT_ATTACKER: Coord = { q: 5, r: 0 };
const DEFAULT_BACKUPS: Coord[] = [
  { q: -2, r: 0 },
  { q: 2, r: 0 },
  { q: 0, r: -2 },
];
type RouteState = { attackerCoord?: Coord; backups?: Coord[] };

function distance(a: Coord, b: Coord) {
  return (
    (Math.abs(a.q - b.q) +
      Math.abs(a.r - b.r) +
      Math.abs(a.q + a.r - b.q - b.r)) /
    2
  );
}

function createFlagPractice(
  side: Side,
  attackerCoord: Coord,
  backups: Coord[],
) {
  const game = newGame();
  applyGameMessage(game, "Attacker", {
    type: "start_attacker",
    coord: attackerCoord,
  });
  for (const coord of backups)
    applyGameMessage(game, "Defender", { type: "place_backup", coord });
  applyGameMessage(game, "Attacker", { type: "confirm" });
  applyGameMessage(game, "Defender", { type: "confirm" });

  const kind: PieceKind = side === "Attacker" ? "Attack" : "AntiVirus";
  const board =
    game.player_boards[side.toLowerCase() as "attacker" | "defender"];
  const anchors = board.tiles
    .filter((tile) => tile.piece && PIECES[tile.piece].side === side)
    .map((tile) => tile.coord);
  const placement = generateAllCoords().find((coord) => {
    const tile = board.tiles.find(
      (entry) => distance(entry.coord, coord) === 0,
    );
    return (
      tile &&
      !tile.piece &&
      !tile.is_core &&
      tile.immobile_turns === 0 &&
      anchors.some((anchor) => distance(anchor, coord) === 1)
    );
  });
  if (!placement) throw new Error("練習用の駒を配置できるマスがありません。");
  applyGameMessage(game, side, { type: "place", kind, coord: placement });

  // Confirm both placements so the practice screen opens in the flagging phase.
  applyGameMessage(game, side, { type: "confirm" });
  applyGameMessage(game, side === "Attacker" ? "Defender" : "Attacker", {
    type: "confirm",
  });

  const target = side === "Attacker" ? backups[0] : attackerCoord;
  return { game, target, kind };
}

export default function TutorialFlagPracticePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const side: Side =
    searchParams.get("side") === "company" ? "Defender" : "Attacker";
  const routeState = (location.state ?? {}) as RouteState;
  const attackerCoord = routeState.attackerCoord ?? DEFAULT_ATTACKER;
  const backups = routeState.backups ?? DEFAULT_BACKUPS;
  const [setup] = useState(() =>
    createFlagPractice(side, attackerCoord, backups),
  );
  const [game, setGame] = useState<Game>(setup.game);
  const [resolved, setResolved] = useState(false);
  const [message, setMessage] = useState(
    "光っている相手の駒を右クリックして、攻撃先の旗を置いてください。",
  );
  const view = gameView(game, side);
  const targetTile = game.board.tiles.find(
    (tile) => distance(tile.coord, setup.target) === 0,
  );
  const board = {
    ...view.board,
    // この短い練習では、旗を置く対象を理解できるよう相手の対象駒だけ表示する。
    tiles: view.board.tiles.map((tile) =>
      distance(tile.coord, setup.target) === 0 && targetTile
        ? { ...tile, piece: targetTile.piece }
        : tile,
    ),
  };
  const currentLabel = side === "Attacker" ? "クラッカー側" : "カンパニー側";
  const ownAttackCount = view.my_attack_count;
  const targetFlagPlaced = view.my_flags.some(
    (flag) => flag.q === setup.target.q && flag.r === setup.target.r,
  );

  const flagTarget = () => {
    if (resolved) return;
    applyGameMessage(game, side, { type: "toggle_flag", coord: setup.target });
    setGame({ ...game });
    setMessage(
      "旗を置けました。行動を確定すると、攻撃回数に応じて旗のマスを攻撃します。",
    );
  };

  const handleRightClick = (coord: Coord) => {
    if (coord.q !== setup.target.q || coord.r !== setup.target.r) {
      setMessage("この練習では、光っている相手の駒を右クリックしてください。");
      return;
    }
    try {
      flagTarget();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "旗を置けませんでした。",
      );
    }
  };

  const resolveAttack = () => {
    if (
      !view.my_flags.some(
        (flag) => flag.q === setup.target.q && flag.r === setup.target.r,
      )
    ) {
      setMessage("先に赤く示したマスへ旗を置いてください。");
      return;
    }
    try {
      const opponent: Side = side === "Attacker" ? "Defender" : "Attacker";
      applyGameMessage(game, side, { type: "confirm" });
      applyGameMessage(game, opponent, { type: "confirm" });
      setGame({ ...game });
      setResolved(true);
      setMessage(
        game.board.tiles.find(
          (tile) => distance(tile.coord, setup.target) === 0,
        )?.piece === null
          ? "攻撃が命中し、相手の駒が破壊されました。"
          : "攻撃を解決しました。",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "攻撃を解決できませんでした。",
      );
    }
  };

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button
          className="tutorial-back"
          type="button"
          onClick={() =>
            navigate(
              side === "Attacker"
                ? "/tutorial/cracker/pieces"
                : "/tutorial/company/pieces",
              { state: routeState },
            )
          }
        >
          ← 駒の説明へ戻る
        </button>
        <div className="tutorial-mark" aria-label="TVC">
          T<span>V</span>C
        </div>
        <span className="tutorial-side-label">FLAG PRACTICE</span>
      </header>
      <section className="tutorial-content tutorial-practice-content">
        <p className="tutorial-eyebrow">{currentLabel} / 旗を使った攻撃</p>
        <h1>{resolved ? "旗への攻撃を確認しました" : "旗を置いて攻撃する"}</h1>
        <p className="tutorial-lead">
          {resolved
            ? "チュートリアルはここまでです。実際の対戦を始めるには、ホーム画面に戻って「始める」ボタンを押してください。"
            : "駒を置いただけでは攻撃先は決まりません。攻撃したい相手のマスに旗を置き、行動を確定して攻撃結果を確認しましょう。"}
        </p>
        <div className="tutorial-practice-layout">
          <div className="tutorial-practice-board">
            <HexBoard
              board={board}
              highlightedCoords={resolved ? [] : [setup.target]}
              tutorialFlagHintCoord={!resolved && !targetFlagPlaced ? setup.target : null}
              myFlags={view.my_flags}
              onTileRightClick={handleRightClick}
            />
            <p>矢印の先の相手駒を右クリックして旗を置きます。</p>
          </div>
          <aside className="tutorial-placement-card tutorial-practice-card">
            <span className="tutorial-side-label">{currentLabel}の攻撃</span>
            <h2>旗のマスを攻撃する</h2>
            <p>
              この練習では攻撃駒を1個配置済みです。攻撃回数は{" "}
              <b>{ownAttackCount}</b> 回です。
            </p>
            <div className="tutorial-flag-count-note">
              <strong>攻撃回数は、駒で決まります</strong>
              <p>
                攻撃回数は旗の数ではなく、盤面にある攻撃駒の攻撃力の合計です。たとえば、ランサムウェアとアンチウイルスは各1回、DDoSは2回分です。特定のシナジーで回数が増えることもあります。
              </p>
              <p>
                攻撃1回ごとに、置いた旗の中から攻撃先が選ばれます。旗が1本もない場合は攻撃先がなく、攻撃できません。攻撃回数と狙いたいマスを考えて旗を置くことが大切です。
              </p>
            </div>
            <p>
              旗を置いたあと行動を確定すると、両陣営の行動が揃った時点で攻撃が解決されます。
            </p>
            {message && (
              <p className="tutorial-practice-message" role="status">
                {message}
              </p>
            )}
            {!resolved ? (
              <button
                className="tutorial-next-piece"
                type="button"
                onClick={resolveAttack}
              >
                行動を確定して攻撃する <span aria-hidden="true">→</span>
              </button>
            ) : (
              <button
                className="tutorial-next-piece"
                type="button"
                onClick={() => navigate("/")}
              >
                ホームに戻って「始める」へ <span aria-hidden="true">→</span>
              </button>
            )}
          </aside>
        </div>
      </section>
    </main>
  );
}
