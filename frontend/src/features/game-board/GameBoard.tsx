import { useMemo, useState } from 'react'
import {
  chooseGamePosition,
  submitGameTurn,
  type GameAction,
  type GameCard,
  type GameCell,
  type GamePublicView,
  type GameView,
  type PlayerRole,
  type QueuedGameAction,
} from '../../services/api'
import { getTargetOptions, type TargetKind } from './targeting'

import './GameBoard.css'

interface GameBoardProps {
  roomId: string
  playerToken: string
  playerRole: PlayerRole
  publicGame: GamePublicView
  game: GameView | null
  onGameUpdate: (game: GameView) => void
}

const CARD_LABELS: Record<GameCard['kind'], string> = {
  occupy: '占領',
  attack: '攻撃',
  base: '拠点',
}

const CARD_DESCRIPTIONS: Record<GameCard['kind'], string> = {
  occupy: '隣接する空きマスを占領',
  attack: '攻撃側は拠点、企業側は占領地を攻撃',
  base: '第一リングまたは拠点の隣に設置',
}

function cellPosition(cell: GameCell) {
  const centerX = 340
  const centerY = 280
  const angle = (cell.sector * 60 - 90 + (cell.midpoint ? 30 : 0)) * Math.PI / 180
  const radius = cell.ring * 60 * (cell.midpoint ? Math.cos(Math.PI / 6) : 1)

  return {
    x: centerX + radius * Math.cos(angle),
    y: centerY + radius * Math.sin(angle),
  }
}

export default function GameBoard({
  roomId,
  playerToken,
  playerRole,
  publicGame,
  game,
  onGameUpdate,
}: GameBoardProps) {
  const [selectedCardId, setSelectedCardId] = useState<number | null>(null)
  const [queued, setQueued] = useState<QueuedGameAction[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const activeGame = game ?? { public: publicGame, hand: [] }
  const { public: board } = activeGame
  const isMyTurn = board.active_role === playerRole
    && board.phase === 'playing'
    && board.winner === null
  const selectedCard = activeGame.hand.find((card) => card.id === selectedCardId)
  const cellPositions = useMemo(
    () => new Map(board.cells.map((cell) => [cell.id, cellPosition(cell)])),
    [board.cells]
  )
  const queuedCardIds = new Set(queued.map(({ card }) => card.id))
  const targetOptions = getTargetOptions(board, playerRole, queued)
  const availableKinds = !isMyTurn || queued.length >= 3
    ? new Set<GameCard['kind']>()
    : selectedCard
      ? new Set<GameCard['kind']>([selectedCard.kind])
      : new Set(
        activeGame.hand
          .filter((card) => !queuedCardIds.has(card.id))
          .map((card) => card.kind)
      )
  const visibleTargetKinds = new Map<string, TargetKind[]>()
  for (const kind of availableKinds) {
    for (const targetId of targetOptions[kind]) {
      visibleTargetKinds.set(targetId, [
        ...(visibleTargetKinds.get(targetId) ?? []),
        kind,
      ])
    }
  }

  const updateGame = (updated: GameView) => {
    onGameUpdate(updated)
    setSelectedCardId(null)
    setError('')
  }

  const handleCellClick = async (cell: GameCell) => {
    if (loading) return

    if (board.phase === 'choosing_position') {
      if (playerRole !== 'attacker' || !cell.midpoint || cell.ring !== 3) return
      try {
        setLoading(true)
        updateGame(await chooseGamePosition(roomId, playerToken, cell.id))
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : '開始位置を選択できませんでした')
      } finally {
        setLoading(false)
      }
      return
    }

    if (!isMyTurn || !selectedCard || queued.length >= 3 || queuedCardIds.has(selectedCard.id)) return
    if (!targetOptions[selectedCard.kind].includes(cell.id)) return

    const action: GameAction = {
      kind: selectedCard.kind,
      card_id: selectedCard.id,
      target_id: cell.id,
    }
    setQueued((current) => [...current, { action, card: selectedCard }])
    setSelectedCardId(null)
  }

  const handleSubmit = async () => {
    if (!isMyTurn || loading) return
    try {
      setLoading(true)
      const result = await submitGameTurn(
        roomId,
        playerToken,
        queued.map(({ action }) => action)
      )
      updateGame(result)
      setQueued([])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'カードを処理できませんでした')
    } finally {
      setLoading(false)
    }
  }

  const roleLabel = playerRole === 'attacker' ? '攻撃側' : '企業側'
  const turnLabel = board.active_role === 'attacker' ? '攻撃側' : '企業側'
  const actionInstructions = board.phase === 'choosing_position'
    ? '外周の6つの中点から開始位置を選択してください。'
    : isMyTurn
      ? selectedCard
      ? `${CARD_LABELS[selectedCard.kind]}可能なマスが強調表示されています。`
      : 'カードを選択すると、占領・攻撃・拠点設置が可能なマスを表示します。最大3枚。'
      : '相手のターンです。'

  return (
    <main className="app game-screen">
      <header className="header">
        <div className="logo">C<span>×</span>C</div>
        <div className="header-label">ONLINE CARD BATTLE</div>
      </header>

      <section className="game-layout" aria-label="対戦画面">
        <div className="game-heading">
          <div>
            <p className="eyebrow">ROOM {roomId}</p>
            <h1>HEX BATTLE</h1>
          </div>
          <div className="turn-status">
            <span>あなたは{roleLabel}</span>
            <strong>{board.winner ? 'GAME OVER' : `TURN ${board.round} · ${turnLabel}`}</strong>
          </div>
        </div>

        <div className="game-status-bar">
          <div className="health-stat attacker-stat">
            <span>攻撃側 耐久</span>
            <strong>{board.attacker_health} / 20</strong>
          </div>
          <div className="health-stat core-stat">
            <span>核拠点 耐久</span>
            <strong>{board.core_health} / 5</strong>
          </div>
          <div className="turn-hint" aria-live="polite">{actionInstructions}</div>
        </div>

        <div className="board-legend" aria-label="盤面の凡例">
          <span><i className="legend-occupied" />攻撃側の占領地</span>
          <span><i className="legend-occupy-target" />占領可能</span>
          <span><i className="legend-attack-target" />攻撃可能</span>
          <span><i className="legend-base-target" />拠点設置可能</span>
        </div>

        <div className="game-board-panel">
          <svg className="hex-board" viewBox="0 0 680 560" role="img" aria-label="六角形のゲーム盤">
            {board.cells.flatMap((cell) =>
              cell.neighbors
                .filter((neighborId) => cell.id < neighborId)
                .map((neighborId) => {
                  const start = cellPositions.get(cell.id)
                  const end = cellPositions.get(neighborId)
                  if (!start || !end) return null
                  return (
                    <line
                      key={`${cell.id}-${neighborId}`}
                      className="board-road"
                      x1={start.x}
                      y1={start.y}
                      x2={end.x}
                      y2={end.y}
                    />
                  )
                })
            )}

            {board.cells.map((cell) => {
              const position = cellPositions.get(cell.id)
              if (!position) return null
              const isCore = cell.id === 'core'
              const isOccupied = cell.occupied_by_attacker
              const isStartChoice = board.phase === 'choosing_position' && cell.ring === 3 && cell.midpoint
              const targetKinds = visibleTargetKinds.get(cell.id) ?? []
              const classes = [
                'board-cell',
                isCore ? 'core-cell' : '',
                cell.base_health !== null ? 'base-cell' : '',
                isOccupied ? 'attacker-cell' : '',
                isStartChoice ? 'start-choice-cell' : '',
                cell.midpoint ? 'midpoint-cell' : '',
                targetKinds.length > 0 ? 'legal-target-cell' : '',
                targetKinds.includes('occupy') ? 'legal-occupy-target' : '',
                targetKinds.includes('attack') ? 'legal-attack-target' : '',
                targetKinds.includes('base') ? 'legal-base-target' : '',
              ].filter(Boolean).join(' ')
              const radius = isCore ? 25 : cell.midpoint ? 13 : 17

              return (
                <g
                  key={cell.id}
                  className={classes}
                  role="button"
                  tabIndex={targetKinds.length > 0 || isStartChoice ? 0 : -1}
                  aria-label={`${cell.id}${isCore ? ` 核拠点耐久 ${board.core_health}` : cell.base_health !== null ? ` 拠点耐久 ${cell.base_health}` : ''}${isOccupied ? ' 攻撃側の占領地' : ''}${targetKinds.length ? ` ${targetKinds.map((kind) => ({ occupy: '占領可能', attack: '攻撃可能', base: '拠点設置可能' })[kind]).join('、')}` : ''}`}
                  onClick={() => void handleCellClick(cell)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      void handleCellClick(cell)
                    }
                  }}
                >
                  <circle cx={position.x} cy={position.y} r={radius} />
                  <text x={position.x} y={position.y + 4}>
                    {isCore ? '核' : isOccupied ? 'A' : cell.base_health !== null ? 'B' : ''}
                  </text>
                  {targetKinds.length > 0 && (
                    <circle
                      className="target-indicator"
                      cx={position.x}
                      cy={position.y}
                      r={radius + 7}
                    />
                  )}
                  {!isCore && cell.base_health !== null && (
                    <text className="cell-health" x={position.x} y={position.y + radius + 12}>
                      {cell.base_health}
                    </text>
                  )}
                  {isCore && (
                    <text className="cell-health" x={position.x} y={position.y + 38}>
                      {board.core_health}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>

        <section className="game-controls" aria-label="手札とカード操作">
          <div className="hand-heading">
            <h2>HAND <span>手札 {activeGame.hand.length} / 6</span></h2>
            <span>残り {playerRole === 'attacker' ? board.attacker_deck_size : board.defender_deck_size} 枚</span>
          </div>
          <div className="game-hand">
            {activeGame.hand.map((card) => (
              <button
                key={card.id}
                className={`game-card ${card.kind} ${selectedCardId === card.id ? 'selected' : ''}`}
                disabled={!isMyTurn || loading || queued.length >= 3 || queuedCardIds.has(card.id)}
                onClick={() => setSelectedCardId((current) => current === card.id ? null : card.id)}
              >
                <span className="card-kind">{CARD_LABELS[card.kind]}</span>
                <strong>{card.kind === 'attack' ? `攻撃 ${card.damage ?? 1}` : CARD_LABELS[card.kind]}</strong>
                <small>{CARD_DESCRIPTIONS[card.kind]}</small>
              </button>
            ))}
            {activeGame.hand.length === 0 && (
              <p className="empty-hand">ゲーム情報を読み込んでいます...</p>
            )}
          </div>

          <div className="queued-actions">
            <div className="queued-heading">
              <strong>カード配置 <span>{queued.length} / 3</span></strong>
              <button
                className="clear-actions"
                disabled={queued.length === 0 || loading}
                onClick={() => setQueued([])}
              >
                すべて取り消す
              </button>
            </div>
            <ol>
              {[0, 1, 2].map((index) => {
                const item = queued[index]
                return (
                  <li key={index} className={item ? 'filled' : ''}>
                    <span>{index + 1}</span>
                    {item
                      ? `${CARD_LABELS[item.card.kind]} → ${item.action.target_id}`
                      : 'カード未配置'}
                    {item && (
                      <button
                        aria-label={`${index + 1}番目のカードを取り消す`}
                        onClick={() => setQueued((current) => current.filter((_, actionIndex) => actionIndex !== index))}
                      >
                        ×
                      </button>
                    )}
                  </li>
                )
              })}
            </ol>
            <button
              className="end-turn-button"
              disabled={!isMyTurn || loading || board.winner !== null}
              onClick={() => void handleSubmit()}
            >
              {loading ? '処理中...' : queued.length === 0 ? 'カードを使わずターン終了' : `${queued.length}枚を解決してターン終了`}
            </button>
          </div>
          {error && <p className="game-error" role="alert">{error}</p>}
        </section>
      </section>

      <footer className="footer">
        <span>CRACKER VS COMPANY</span>
        <span>WEB EDITION / DEVELOPMENT BUILD</span>
      </footer>
    </main>
  )
}
