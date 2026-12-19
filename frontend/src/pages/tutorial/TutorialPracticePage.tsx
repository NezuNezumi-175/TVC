import { useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { applyGameMessage, gameView, newGame } from '../../../../worker/src/game'
import type { Coord, Game, Side } from '../../../../worker/src/game'
import { PIECES } from '../../../../worker/src/pieces'
import type { PieceKind } from '../../types/hexGame'
import HexBoard from '../../features/hex-board/hexBoard'
import { generateAllCoords } from '../../features/hex-board/hexMath'
import './TutorialPage.css'

const DEFAULT_ATTACKER: Coord = { q: 5, r: 0 }
const DEFAULT_BACKUPS: Coord[] = [{ q: -2, r: 0 }, { q: 2, r: 0 }, { q: 0, r: -2 }]
const ATTACKER_PIECES: PieceKind[] = ['Attack', 'DDoS', 'Anonymous', 'Trojan']
const DEFENDER_PIECES: PieceKind[] = ['Vpn', 'FW', 'DDoSScrubbing', 'Secure', 'AntiVirus']
const PIECE_LABELS: Partial<Record<PieceKind, string>> = {
  Attack: 'ランサムウェア', DDoS: 'DDoS', Anonymous: '匿名駒', Trojan: 'トロイの木馬',
  Vpn: 'VPN', FW: 'ファイアウォール', DDoSScrubbing: 'DDoSスクラビング', Secure: 'セキュア', AntiVirus: 'アンチウイルス',
}

type PracticeState = { attackerCoord?: Coord; backups?: Coord[] }
type TurnReport = { turn: number; attackCount: number; coreHits: number; destroyed: number }

function distance(a: Coord, b: Coord) {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2
}

function setupPractice(attackerCoord: Coord, backups: Coord[]): Game {
  const game = newGame()
  applyGameMessage(game, 'Attacker', { type: 'start_attacker', coord: attackerCoord })
  for (const coord of backups) applyGameMessage(game, 'Defender', { type: 'place_backup', coord })
  // 初期探知はチュートリアル内で済ませた前提で配置フェーズまで進める。
  applyGameMessage(game, 'Attacker', { type: 'confirm' })
  applyGameMessage(game, 'Defender', { type: 'confirm' })
  return game
}

export default function TutorialPracticePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const side: Side = searchParams.get('side') === 'company' ? 'Defender' : 'Attacker'
  const isAttacker = side === 'Attacker'
  const routeState = (location.state ?? {}) as PracticeState
  const attackerCoord = routeState.attackerCoord ?? DEFAULT_ATTACKER
  const backups = routeState.backups ?? DEFAULT_BACKUPS
  const [game, setGame] = useState(() => setupPractice(attackerCoord, backups))
  const [selectedPiece, setSelectedPiece] = useState<PieceKind | null>(null)
  const [message, setMessage] = useState('駒を選んで空きマスに配置します。右クリックで攻撃先のフラッグを立てます。')
  const [reports, setReports] = useState<TurnReport[]>([])
  const [finished, setFinished] = useState(false)
  const view = gameView(game, side)
  const ownPieces = isAttacker ? ATTACKER_PIECES : DEFENDER_PIECES
  const selectedSpec = selectedPiece ? PIECES[selectedPiece] : null

  const placementCandidates = useMemo(() => {
    if (!selectedPiece || !selectedSpec || game.phase !== 'Placement' || view.my_placements_left < 1) return []
    const perTurnCount = game.placed_kinds_this_turn[selectedPiece] ?? 0
    const totalCount = game.placed_kinds_total[selectedPiece] ?? 0
    if (selectedSpec.perTurnLimit !== undefined && perTurnCount >= selectedSpec.perTurnLimit) return []
    if (selectedSpec.gameLimit !== undefined && totalCount >= selectedSpec.gameLimit) return []
    const availableTurn = selectedSpec.cooldownTurns === undefined || game.last_placed_turn[selectedPiece] === undefined
      ? 1 : game.last_placed_turn[selectedPiece]! + selectedSpec.cooldownTurns
    if (game.turn < availableTurn) return []
    const reach = selectedSpec.range === 'TwoAway' ? 2 : 1
    const anchors = view.board.tiles.filter((tile) => tile.piece !== null).map((tile) => tile.coord)
    return view.board.tiles
      .filter((tile) => !tile.is_core && tile.immobile_turns === 0 && !tile.piece && anchors.some((anchor) => distance(anchor, tile.coord) <= reach))
      .map((tile) => tile.coord)
  }, [game, selectedPiece, selectedSpec, view.board.tiles, view.my_placements_left])

  const runAction = (action: () => void) => {
    try {
      action()
      setGame({ ...game })
      setMessage('')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'その操作はできません。')
    }
  }

  const onLeftClick = (coord: Coord, tile: { can_cancel: boolean }) => {
    if (finished || game.phase !== 'Placement') return
    if (tile.can_cancel) {
      runAction(() => applyGameMessage(game, side, { type: 'cancel_place', coord }))
    } else if (selectedPiece) {
      runAction(() => applyGameMessage(game, side, { type: 'place', kind: selectedPiece, coord }))
    }
  }

  const onRightClick = (coord: Coord) => {
    if (finished || game.phase !== 'Flagging') return
    runAction(() => applyGameMessage(game, side, { type: 'toggle_flag', coord }))
  }

  const placeOpponentPiece = (opponent: Side) => {
    const kind: PieceKind = opponent === 'Attacker'
      ? (game.turn === 1 ? 'Attack' : 'DDoS')
      : (game.turn === 1 ? 'FW' : 'AntiVirus')
    const opponentBoard = game.player_boards[opponent.toLowerCase() as 'attacker' | 'defender']
    const userBoard = game.player_boards[side.toLowerCase() as 'attacker' | 'defender']
    const anchors = opponentBoard.tiles
      .filter((tile) => tile.piece && PIECES[tile.piece].side === opponent)
      .map((tile) => tile.coord)
    const reach = PIECES[kind].range === 'TwoAway' ? 2 : 1
    const target = generateAllCoords().find((coord) => {
      const opponentTile = opponentBoard.tiles.find((tile) => distance(tile.coord, coord) === 0)
      const userTile = userBoard.tiles.find((tile) => distance(tile.coord, coord) === 0)
      return opponentTile && userTile && !opponentTile.piece && !userTile.piece && !opponentTile.is_core &&
        opponentTile.immobile_turns === 0 && anchors.some((anchor) => distance(anchor, coord) <= reach)
    })
    if (target) applyGameMessage(game, opponent, { type: 'place', kind, coord: target })
  }

  const advancePractice = () => {
    if (finished) return
    const opponent: Side = isAttacker ? 'Defender' : 'Attacker'
    try {
      if (game.phase === 'Placement') {
        applyGameMessage(game, side, { type: 'confirm' })
        placeOpponentPiece(opponent)
        applyGameMessage(game, opponent, { type: 'confirm' })
        setSelectedPiece(null)
        setMessage('配置を確定しました。盤面で攻撃したい相手マスを右クリックしてフラッグを立ててください。')
      } else if (game.phase === 'Flagging') {
        const aiTarget = opponent === 'Attacker'
          ? (game.board.tiles.find((tile) => tile.piece === 'Backup')?.coord ?? { q: 0, r: 0 })
          : attackerCoord
        const opponentFlags = game.flags[opponent.toLowerCase() as 'attacker' | 'defender']
        if (!opponentFlags.some((flag) => distance(flag, aiTarget) === 0))
          applyGameMessage(game, opponent, { type: 'toggle_flag', coord: aiTarget })
        const turn = game.turn
        const attackCount = gameView(game, side).my_attack_count
        const hitsBefore = game.core_hits
        const pieceCountBefore = game.board.tiles.filter((tile) => tile.piece !== null).length
        applyGameMessage(game, side, { type: 'confirm' })
        applyGameMessage(game, opponent, { type: 'confirm' })
        const pieceCountAfter = game.board.tiles.filter((tile) => tile.piece !== null).length
        setReports((current) => [...current, {
          turn,
          attackCount,
          coreHits: game.core_hits - hitsBefore,
          destroyed: Math.max(0, pieceCountBefore - pieceCountAfter),
        }])
        if (game.phase === 'Finished' || turn >= 2) setFinished(true)
        else setMessage('1ターン目の攻撃結果です。確認ボタンから2ターン目へ進めます。')
      } else if (game.phase === 'Attack') {
        applyGameMessage(game, side, { type: 'confirm' })
        applyGameMessage(game, opponent, { type: 'confirm' })
        // この短い練習では探知を省略し、2ターン目の駒配置へ進める。
        applyGameMessage(game, side, { type: 'confirm' })
        applyGameMessage(game, opponent, { type: 'confirm' })
        setMessage('2ターン目が始まりました。駒を配置して次の攻撃を準備してください。')
      }
      setGame({ ...game })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ターンを進められませんでした。')
      setGame({ ...game })
    }
  }

  const currentLabel = isAttacker ? 'クラッカー側' : 'カンパニー側'
  const phaseLabel = game.phase === 'Placement' ? '駒を配置' : game.phase === 'Flagging' ? '攻撃先を指定' : '攻撃結果'
  const actionLabel = game.phase === 'Placement' ? '配置を確定してフラッグへ'
    : game.phase === 'Flagging' ? 'フラッグを確定して攻撃'
      : '攻撃結果を確認して次へ'

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate(isAttacker ? '/tutorial/cracker/pieces' : '/tutorial/company/pieces', { state: routeState })}>駒の説明へ戻る</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <span className="tutorial-side-label">MATCH PRACTICE</span>
      </header>
      <section className="tutorial-content tutorial-practice-content">
        <p className="tutorial-eyebrow">{currentLabel} / 2ターン実戦練習 / {phaseLabel}</p>
        <h1>{finished ? '2ターンの練習が終了しました' : `${game.turn}ターン目：${phaseLabel}`}</h1>
        <p className="tutorial-lead">駒の配置、攻撃先の指定、攻撃結果の確認までを2ターン体験します。相手側の行動は練習用AIが進めます。</p>
        {!finished ? (
          <>
            <div className="tutorial-practice-status">
              <span>攻撃回数 <b>{view.my_attack_count}</b></span>
              <span>コアへの命中 <b>{game.core_hits} / 3</b></span>
              <span>配置できる駒 <b>{view.my_placements_left} / 3</b></span>
            </div>
            <div className="tutorial-practice-layout">
              <div className="tutorial-practice-board">
                <HexBoard board={view.board} attackEvents={game.phase === 'Attack' ? game.attack_events : []}
                  highlightedCoords={placementCandidates} myFlags={view.my_flags} scanRecords={view.my_scan_records}
                  onTileLeftClick={onLeftClick} onTileRightClick={onRightClick} />
                <p>駒フェーズ：駒を選んでからマスをクリック。フラッグフェーズ：攻撃先を右クリック。</p>
              </div>
              <aside className="tutorial-placement-card tutorial-practice-card">
                <span className="tutorial-side-label">{currentLabel}の行動</span>
                <h2>{game.phase === 'Placement' ? '配置する駒を選ぶ' : game.phase === 'Flagging' ? '攻撃先を選ぶ' : '攻撃結果'}</h2>
                {game.phase === 'Placement' && <div className="tutorial-practice-pieces">
                  {ownPieces.map((kind) => <button key={kind} type="button" className={selectedPiece === kind ? 'is-selected' : ''}
                    onClick={() => setSelectedPiece((current) => current === kind ? null : kind)}>{PIECE_LABELS[kind]}</button>)}
                </div>}
                {game.phase === 'Placement' && <p>{selectedPiece ? `${PIECE_LABELS[selectedPiece]}を選択中です。光るマスをクリックして配置します。` : '駒を配置せず、フラッグだけを設定することもできます。'}</p>}
                {game.phase === 'Flagging' && <>
                  <p>盤面の相手駒またはコアを右クリックして攻撃先を指定してください。フラッグ：{view.my_flags.length}個</p>
                  <div className="tutorial-flag-count-note"><strong>攻撃回数とフラッグ数</strong><p>攻撃回数は駒の攻撃力の合計です。各攻撃は設定したフラッグから対象を選びます。</p></div>
                </>}
                {game.phase === 'Attack' && <p>攻撃が解決されました。盤面と下のターン記録を確認してください。</p>}
                {message && <p className="tutorial-practice-message" role="status">{message}</p>}
                <button className="tutorial-next-piece" type="button" onClick={advancePractice}>{actionLabel} <span aria-hidden="true">→</span></button>
              </aside>
            </div>
          </>
        ) : (
          <div className="tutorial-practice-complete">
            <h2>練習結果</h2>
            {reports.map((report) => <p key={report.turn}>{report.turn}ターン目：攻撃回数 {report.attackCount}、コア命中 +{report.coreHits}、破壊された駒 {report.destroyed}</p>)}
            <p>駒の配置、攻撃先の指定、攻撃解決までを体験しました。</p>
            <button className="tutorial-next-piece" type="button" onClick={() => navigate('/')}>ホームへ戻る <span aria-hidden="true">→</span></button>
          </div>
        )}
      </section>
    </main>
  )
}
