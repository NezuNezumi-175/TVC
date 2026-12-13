import { useEffect, useMemo, useRef, useState } from 'react'
import {
  chooseGamePosition,
  advanceGameResolution,
  submitGameTurn,
  previewGameTurn,
  redrawGameCard,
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
  placement: '配置',
  firewall: 'ファイアウォール',
  reclaim: '奪還',
}

const CARD_DESCRIPTIONS: Record<GameCard['kind'], string> = {
  occupy: '隣接する空きマスを占領',
  attack: '攻撃側は拠点、企業側は占領地を攻撃',
  placement: '第一リングまたは配置の隣に設置',
  firewall: '攻撃側領地と隣接マスの間に設置',
  reclaim: '攻撃側に占領されたマスを取り返す',
}

const CARD_NAMES: Record<GameCard['name'], string> = {
  standard: '標準', vpn_equipment: 'VPN機器', zero_day: 'ゼロデイ攻撃',
  ransomware: 'ランサムウェア', virus: 'ウイルス', ddos: 'DDoS',
  f5_attack: 'F5アタック', worm: 'ワーム', trojan_horse: 'トロイの木馬',
  prompt_injection: 'プロンプトインジェクション', emot: 'EMOT', xss: 'XSS', spyware: 'スパイウェア',
  firewall: 'ファイアウォール', vpn: 'VPN', ddos_scrubbing: 'DDoSスクラビング', sandbox: 'サンドボックス',
  edr: 'EDR', decoy: 'デコイ', waf: 'WAF', backup: 'バックアップ',
  reclaim: '奪還',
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
  const [previewBoard, setPreviewBoard] = useState<GamePublicView | null>(null)
  const [previewKey, setPreviewKey] = useState('')
  const previewRequest = useRef(0)
  const advancing = useRef(false)

  const activeGame = game ?? { public: publicGame, hand: [] }
  const { public: liveBoard } = activeGame
  const queuedKey = JSON.stringify(queued.map(({ action }) => action))
  const previewReady = queued.length === 0 || previewKey === queuedKey
  const board = queued.length === 0 ? liveBoard : (previewReady && previewBoard ? previewBoard : liveBoard)
  const selectionSubmitted = playerRole === 'attacker'
    ? board.attacker_submitted : board.defender_submitted
  const isMyTurn = board.phase === 'planning'
    && !selectionSubmitted
    && liveBoard.winner === null
  const selectedCard = activeGame.hand.find((card) => card.id === selectedCardId)
  const cellPositions = useMemo(
    () => new Map(board.cells.map((cell) => [cell.id, cellPosition(cell)])),
    [board.cells]
  )
  const queuedCardIds = new Set(queued.map(({ card }) => card.id))
  const targetOptions = getTargetOptions(board, playerRole, [])

  useEffect(() => {
    if (queued.length === 0) {
      setPreviewBoard(null)
      setPreviewKey('')
      return
    }
    const requestId = ++previewRequest.current
    const requestKey = JSON.stringify(queued.map(({ action }) => action))
    void previewGameTurn(roomId, playerToken, queued.map(({ action }) => action))
      .then((preview) => {
        if (previewRequest.current === requestId) {
          setPreviewBoard(preview)
          setPreviewKey(requestKey)
        }
      })
      .catch((reason) => {
        if (previewRequest.current === requestId) {
          setError(reason instanceof Error ? reason.message : '選択内容を再計算できませんでした')
          setQueued([])
          setSelectedCardId(null)
        }
      })
  }, [queued, roomId, playerToken, liveBoard])
  const availableKinds = !isMyTurn || queued.length >= 3
    ? new Set<GameCard['kind']>()
    : selectedCard
      ? new Set<GameCard['kind']>([selectedCard.kind])
      : new Set(
        activeGame.hand
          .filter((card) => !queuedCardIds.has(card.id))
          .map((card) => card.kind)
      )
  const canPlaceFirewall = availableKinds.has('firewall')
  const visibleTargetKinds = new Map<string, TargetKind[]>()
  for (const kind of availableKinds) {
    const targetKind: TargetKind = kind === 'placement' ? 'base' : kind
    for (const targetId of targetOptions[targetKind]) {
      visibleTargetKinds.set(targetId, [
        ...(visibleTargetKinds.get(targetId) ?? []),
        targetKind,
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

    if (!isMyTurn || !previewReady || !selectedCard || queued.length >= 3 || queuedCardIds.has(selectedCard.id)) return
    if (selectedCard.kind === 'firewall') return
    const selectedTargetKind: TargetKind = selectedCard.kind === 'placement' ? 'base' : selectedCard.kind
    if (!targetOptions[selectedTargetKind].includes(cell.id)) return

    const action: GameAction = {
      kind: selectedCard.kind === 'placement' ? 'base' : selectedCard.kind,
      card_id: selectedCard.id,
      target_id: cell.id,
    }
    setQueued((current) => [...current, { action, card: selectedCard }])
    setSelectedCardId(null)
  }

  const handleEdgeClick = (edgeFrom: string, edgeTo: string) => {
    if (!isMyTurn || !previewReady || !selectedCard || queued.length >= 3 || queuedCardIds.has(selectedCard.id) || loading) return
    const canonicalEdge = [edgeFrom, edgeTo].sort().join('>')
    let action: GameAction
    if (selectedCard.kind === 'firewall') {
      if (!targetOptions.firewall.includes(canonicalEdge)) return
      action = { kind: 'firewall', card_id: selectedCard.id, edge_from: edgeFrom, edge_to: edgeTo }
    } else if (selectedCard.kind === 'attack') {
      if (!targetOptions.attack.includes(canonicalEdge)) return
      action = { kind: 'attack', card_id: selectedCard.id, target_id: canonicalEdge }
    } else return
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

  const handleRedraw = async () => {
    if (!isMyTurn || !selectedCard || queuedCardIds.has(selectedCard.id) || loading) return
    try {
      setLoading(true)
      updateGame(await redrawGameCard(roomId, playerToken, selectedCard.id))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'カードを交換できませんでした')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (playerRole !== 'attacker' || board.phase !== 'resolving' || board.winner) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const advance = async () => {
      if (!active || advancing.current) return
      advancing.current = true
      try {
        const updated = await advanceGameResolution(roomId, playerToken)
        if (active) onGameUpdate(updated)
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'カードの解決を進められませんでした')
      } finally {
        advancing.current = false
        if (active) timer = setTimeout(() => void advance(), 900)
      }
    }
    timer = setTimeout(() => void advance(), 500)
    return () => { active = false; clearTimeout(timer) }
  }, [board.phase, board.winner, onGameUpdate, playerRole, playerToken, roomId])

  const roleLabel = playerRole === 'attacker' ? '攻撃側' : '企業側'
  const turnLabel = board.active_role === 'attacker' ? '攻撃側' : '防御側'
  const actionInstructions = board.phase === 'choosing_position'
    ? '外周の6つの中点から開始位置を選択してください。'
    : board.phase === 'resolving'
      ? `解決中 ${board.resolution_step! < 6 ? `${turnLabel}${Math.floor(board.resolution_step! / 2) + 1}番` : ''} · ${board.last_resolution ?? ''}`
      : isMyTurn
        ? selectedCard
          ? selectedCard.kind === 'firewall'
            ? 'ファイアウォールを置く道を選択してください。'
            : `${CARD_LABELS[selectedCard.kind]}可能なマスが強調表示されています。`
          : 'カードを最大3枚選び、確定してください。'
        : '選択を確定しました。相手の選択を待っています。'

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
            <strong>{board.winner ? 'GAME OVER' : board.phase === 'resolving' ? `RESOLVING ${board.resolution_step ?? 0} / 6` : `ROUND ${board.round} · ${board.phase === 'planning' ? '同時選択' : turnLabel}`}</strong>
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
          <div className="turn-hint" aria-live="polite">{selectedCard?.kind === 'firewall' && isMyTurn ? '光る道をクリックすると、攻撃側領地の境界に設置できます。' : actionInstructions}</div>
        </div>

        <div className="board-legend" aria-label="盤面の凡例">
          <span><i className="legend-occupied" />攻撃側の占領地</span>
          <span><i className="legend-occupy-target" />占領可能</span>
          <span><i className="legend-attack-target" />攻撃可能</span>
          <span><i className="legend-base-target" />配置可能</span>
          <span><i className="legend-firewall-target" />ファイアウォール設置可能</span>
          <span><i className="legend-installed-firewall" />設置済み・耐久表示</span>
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
                  const edgeKey = [cell.id, neighborId].sort().join('>')
                  const firewall = board.firewalls.find((item) =>
                    [item.from, item.to].sort().join('>') === edgeKey)
                  const isFirewallTarget = targetOptions.firewall.includes(edgeKey)
                  const isAttackTarget = targetOptions.attack.includes(edgeKey)
                  return (
                    <line
                      key={`${cell.id}-${neighborId}`}
                      className={`board-road ${isFirewallTarget && canPlaceFirewall ? 'legal-firewall-target' : ''} ${isAttackTarget && selectedCard?.kind === 'attack' ? 'legal-attack-target' : ''}`}
                      x1={start.x}
                      y1={start.y}
                      x2={end.x}
                      y2={end.y}
                      role={(isFirewallTarget && selectedCard?.kind === 'firewall') || (isAttackTarget && selectedCard?.kind === 'attack') ? 'button' : undefined}
                      tabIndex={(isFirewallTarget && selectedCard?.kind === 'firewall') || (isAttackTarget && selectedCard?.kind === 'attack') ? 0 : -1}
                      aria-label={firewall ? `ファイアウォール 耐久${firewall.health}` : `${cell.id}と${neighborId}の道`}
                      onClick={() => void handleEdgeClick(cell.id, neighborId)}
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
                targetKinds.includes('reclaim') ? 'legal-reclaim-target' : '',
              ].filter(Boolean).join(' ')
              const radius = isCore ? 25 : cell.midpoint ? 13 : 17

              return (
                <g
                  key={cell.id}
                  className={classes}
                  role="button"
                  tabIndex={targetKinds.length > 0 || isStartChoice ? 0 : -1}
                  aria-label={`${cell.id}${isCore ? ` 核拠点耐久 ${board.core_health}` : cell.base_health !== null ? ` 配置耐久 ${cell.base_health}` : ''}${cell.placed_card ? ` 配置カード ${CARD_NAMES[cell.placed_card.name]}。${cell.placed_card.effect_text}` : ''}${isOccupied ? ' 攻撃側の占領地' : ''}${targetKinds.length ? ` ${targetKinds.map((kind) => ({ occupy: '占領可能', attack: '攻撃可能', base: '配置可能', firewall: 'ファイアウォール設置可能', reclaim: '奪還可能' })[kind]).join('、')}` : ''}`}
                  onClick={() => void handleCellClick(cell)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      void handleCellClick(cell)
                    }
                  }}
                >
                  {cell.placed_card && <title>{`${cell.placed_card.owner === 'attacker' ? '攻撃側' : '防御側'}：${CARD_NAMES[cell.placed_card.name]} / ${cell.placed_card.effect_text}${cell.placed_card.health !== null ? ` / 耐久 ${cell.placed_card.health}` : ''}`}</title>}
                  <circle cx={position.x} cy={position.y} r={radius} />
                  <text x={position.x} y={position.y + 4}>
                    {isCore ? '核' : isOccupied ? 'A' : cell.base_health !== null ? 'B' : ''}
                  </text>
                  {cell.placed_card && (
                    <text className="placed-card-name" x={position.x} y={position.y + radius + 10}>
                      {CARD_NAMES[cell.placed_card.name]}
                    </text>
                  )}
                  {targetKinds.length > 0 && (
                    <circle
                      className="target-indicator"
                      cx={position.x}
                      cy={position.y}
                      r={radius + 7}
                    />
                  )}
                  {!isCore && cell.base_health !== null && (
                    <text className="cell-health" x={position.x} y={position.y + radius + (cell.placed_card ? 22 : 12)}>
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
            {board.firewalls.map((firewall) => {
              const from = cellPositions.get(firewall.from)
              const to = cellPositions.get(firewall.to)
              if (!from || !to) return null
              const dx = to.x - from.x
              const dy = to.y - from.y
              const length = Math.hypot(dx, dy)
              const ux = dx / length
              const uy = dy / length
              const inset = 20
              const midX = (from.x + to.x) / 2
              const midY = (from.y + to.y) / 2
              return (
                <g key={`firewall-${firewall.from}-${firewall.to}`} className="installed-firewall" aria-label={`設置済みファイアウォール 耐久${firewall.health}`}>
                  <line x1={from.x + ux * inset} y1={from.y + uy * inset} x2={to.x - ux * inset} y2={to.y - uy * inset} />
                  <text x={midX} y={midY - 5}>{firewall.health}</text>
                  <title>{`${firewall.from} と ${firewall.to} の間：ファイアウォール、耐久 ${firewall.health}`}</title>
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
                disabled={!isMyTurn || loading || !previewReady || queued.length >= 3 || queuedCardIds.has(card.id)}
                onClick={() => setSelectedCardId((current) => current === card.id ? null : card.id)}
              >
                <span className="card-kind">{CARD_LABELS[card.kind]}</span>
                <strong>{card.kind === 'attack' ? `攻撃「${CARD_NAMES[card.name]}」 ${card.damage ?? 1}` : `${CARD_LABELS[card.kind]}「${CARD_NAMES[card.name]}」`}</strong>
                <small>{card.effect_text || CARD_DESCRIPTIONS[card.kind]}</small>
                <small>耐性 秘密{card.attributes.secrecy}・分散{card.attributes.distribution}・潜伏{card.attributes.stealth}・強硬{card.attributes.force}</small>
              </button>
            ))}
            {activeGame.hand.length === 0 && (
              <p className="empty-hand">ゲーム情報を読み込んでいます...</p>
            )}
          </div>
          <div className="hand-actions">
            <span>{selectedCard ? `選択中：${CARD_NAMES[selectedCard.name]}` : 'カードを選ぶと交換できます'}</span>
            <button className="redraw-card-button" disabled={!isMyTurn || !selectedCard || queuedCardIds.has(selectedCard.id) || loading} onClick={() => void handleRedraw()}>
              {loading ? '処理中...' : '選択カードを捨てて1枚引く'}
            </button>
          </div>

          <div className="queued-actions">
            <div className="queued-heading">
              <strong>カード選択 <span>{queued.length} / 3</span></strong>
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
                      ? `${CARD_LABELS[item.card.kind]} → ${item.action.kind === 'firewall' ? `${item.action.edge_from}–${item.action.edge_to}` : item.action.target_id}`
                      : 'カード未配置'}
                    {item && (
                      <>
                        <button aria-label={`${index + 1}番目を上へ移動`} disabled={index === 0 || loading}
                          onClick={() => setQueued((current) => {
                            const next = [...current]
                            ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
                            return next
                          })}>↑</button>
                        <button aria-label={`${index + 1}番目を下へ移動`} disabled={index === queued.length - 1 || loading}
                          onClick={() => setQueued((current) => {
                            const next = [...current]
                            ;[next[index + 1], next[index]] = [next[index], next[index + 1]]
                            return next
                          })}>↓</button>
                        <button aria-label={`${index + 1}番目のカードを取り消す`}
                          onClick={() => setQueued((current) => current.filter((_, actionIndex) => actionIndex !== index))}>×</button>
                      </>
                    )}
                  </li>
                )
              })}
            </ol>
            <button
              className="end-turn-button"
              disabled={!isMyTurn || loading || liveBoard.winner !== null}
              onClick={() => void handleSubmit()}
            >
              {loading ? '確定中...' : selectionSubmitted ? '選択確定済み' : queued.length === 0 ? 'カードを使わず確定' : `${queued.length}枚を選択して確定`}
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
