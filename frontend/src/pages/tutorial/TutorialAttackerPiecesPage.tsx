import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { AttackEvent, Coord, PieceKind } from '../../types/hexGame'
import { generateAllCoords } from '../../features/hex-board/hexMath'
import HexBoard from '../../features/hex-board/hexBoard'
import { hexDistance, isSameCoord, makeTutorialBoard } from './tutorialBoard'
import TutorialPhaseStrip from './TutorialPhaseStrip'
import './TutorialPage.css'

const DEFAULT_ATTACKER: Coord = { q: 5, r: 0 }
const DEFAULT_BACKUPS: Coord[] = [{ q: -2, r: 0 }, { q: 2, r: 0 }, { q: 0, r: -2 }]

type PieceStep = {
  kind: PieceKind
  name: string
  range: number
  rangeLabel: string
  description: string
  effect: string
  synergy?: string
  short: string
  color: string
  motif: string
}

const STEPS: PieceStep[] = [
  {
    kind: 'Distributed', name: '分散駒（ワーム）', range: 1, rangeLabel: '自分の駒の隣',
    description: '自分の駒に隣接して配置し、そこを新しい足場として攻撃側の配置範囲を広げる駒です。',
    effect: '攻撃回数には加算されません。隣接する空きマスに自陣の駒を置く足場になり、次の駒を置ける場所を広げます。',
    synergy: 'ランサムウェア→トロイの木馬と一直線に並べると＋2回。トロイの木馬→ランサムウェア→DDoSと並べると＋3回。', short: '分', color: '#f97316', motif: '🪱',
  },
  {
    kind: 'Anonymous', name: '匿名駒（スパイウェア）', range: 1, rangeLabel: '自分の駒の隣',
    description: '正体を隠して活動するスパイウェアです。自分の駒に隣接するマスへ配置します。',
    effect: '匿名駒の周辺をカンパニー側が初めて探知した1回だけ、駒数に含まれません。攻撃回数には加算されず、配置後にワームへ変えることもできます。',
    synergy: 'トロイの木馬→ランサムウェアと一直線に並べると＋2回。', short: 'スパイ', color: '#a855f7', motif: '🕵️',
  },
  {
    kind: 'Attack', name: 'ランサムウェア', range: 1, rangeLabel: '自分の駒の隣',
    description: '相手の駒を攻撃する基本の攻撃駒です。自分の駒に隣接するマスへ置きます。',
    effect: '1個につき攻撃回数が1増えます。攻撃が相手の駒に命中すると、その駒を破壊し、あったマスは次のターンの間だけ不動タイルになります。',
    synergy: 'スパイウェア→トロイの木馬→ランサムウェア、またはワーム→ランサムウェア→トロイの木馬で一直線に並べると＋2回。ワーム→トロイの木馬→ランサムウェア→DDoSなら＋3回。', short: 'ランサム', color: '#ef4444', motif: '🔒',
  },
  {
    kind: 'DDoS', name: 'DDoS駒', range: 1, rangeLabel: '自分の駒の隣',
    description: '一つで大きな攻撃力を持つ駒です。自分の駒に隣接するマスへ配置できます。',
    effect: '1個につき攻撃回数が2増えます。1ターンに1個、ゲーム中に合計3個まで置けます。',
    synergy: 'ワーム→トロイの木馬→ランサムウェア→DDoSと一直線に並べると、さらに攻撃回数が＋3回。', short: 'DDoS', color: '#dc2626', motif: '🌐',
  },
  {
    kind: 'Trojan', name: 'トロイの木馬', range: 2, rangeLabel: '自分の駒から2マス以内',
    description: '自分の駒から2マス以内なら、隣接していないマスにも置けます。配置できる範囲を飛び越えて広げられます。',
    effect: '単体では攻撃回数に加算されません。隣接するランサムウェアが4個になると＋4回。配置後は次のターンを空けて、その次のターンから再び置けます。',
    synergy: 'スパイウェア→トロイの木馬→ランサムウェア、ワーム→ランサムウェア→トロイの木馬なら＋2回。ワーム→トロイの木馬→ランサムウェア→DDoSなら＋3回。', short: 'トロイ', color: '#b91c1c', motif: '🐴',
  },
]

type PlacedPiece = { kind: PieceKind; coord: Coord; step: number }

function distance(a: Coord, b: Coord) {
  return hexDistance(a, b)
}

export default function TutorialAttackerPiecesPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const routeState = location.state as { attackerCoord?: Coord; backups?: Coord[] } | null
  const attackerCoord = routeState?.attackerCoord ?? DEFAULT_ATTACKER
  const backups = routeState?.backups ?? DEFAULT_BACKUPS
  const [stepIndex, setStepIndex] = useState(0)
  const [placedPieces, setPlacedPieces] = useState<PlacedPiece[]>([])
  const [showAttackDemo, setShowAttackDemo] = useState(false)
  const [markerMode, setMarkerMode] = useState(false)
  const [markers, setMarkers] = useState<Coord[]>([])
  const coords = generateAllCoords()
  const step = STEPS[stepIndex]
  const placedThisStep = placedPieces.find((piece) => piece.step === stepIndex)
  const ownPieces = [
    { kind: 'Distributed' as PieceKind, coord: attackerCoord },
    ...placedPieces.map(({ kind, coord }) => ({ kind, coord })),
  ]
  const attackDemoCoord = placedThisStep?.kind === 'Attack'
    ? coords.find((coord) => distance(coord, placedThisStep.coord) === 1 && !(coord.q === 0 && coord.r === 0) && !ownPieces.some((piece) => isSameCoord(piece.coord, coord)))
    : undefined
  const isPlaced = Boolean(placedThisStep)

  const canPlaceAt = (coord: Coord) => {
    if (placedThisStep || (coord.q === 0 && coord.r === 0)) return false
    if (ownPieces.some((piece) => isSameCoord(piece.coord, coord))) return false
    return ownPieces.some((piece) => distance(piece.coord, coord) <= step.range)
  }

  const toggleMarker = (coord: Coord) => {
    setMarkers((current) => current.some((marker) => isSameCoord(marker, coord))
      ? current.filter((marker) => !isSameCoord(marker, coord))
      : [...current, coord])
  }

  const placeAt = (coord: Coord) => {
    if (!canPlaceAt(coord)) return
    setPlacedPieces((current) => [...current, { kind: step.kind, coord, step: stepIndex }])
    setShowAttackDemo(false)
  }

  const nextStep = () => {
    if (stepIndex >= STEPS.length - 1) {
      navigate('/tutorial/cracker/flagging', { state: { attackerCoord, backups, placedPieces } })
      return
    }
    setStepIndex((current) => current + 1)
    setShowAttackDemo(false)
  }

  const displayPieces = [
    ...ownPieces,
    ...(step.kind === 'Attack' && placedThisStep && attackDemoCoord && !showAttackDemo
      ? [{ kind: 'Vpn' as PieceKind, coord: attackDemoCoord }]
      : []),
  ]
  const board = makeTutorialBoard(
    displayPieces,
    showAttackDemo && attackDemoCoord ? [attackDemoCoord] : [],
    placedThisStep ? [placedThisStep.coord] : [],
  )
  const placementCandidates = coords.filter(canPlaceAt)
  const attackEvents: AttackEvent[] = showAttackDemo && attackDemoCoord
    ? [{ side: 'Attacker', coord: attackDemoCoord }]
    : []

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate('/tutorial/initial-scan?side=cracker', { state: { attackerCoord, backups } })}>← 初期探知へ戻る</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>チュートリアルをスキップ ↗</button>
      </header>
      <section className="tutorial-content tutorial-piece-content" aria-labelledby="attacker-pieces-title">
        <p className="tutorial-eyebrow">CRACKER　/　PIECE GUIDE　·　{String(stepIndex + 1).padStart(2, '0')} / 05</p>
        <h1 id="attacker-pieces-title">クラッカー側の駒を配置する</h1>
        <p className="tutorial-lead">駒を一種類ずつ盤面に置き、配置範囲と効果を確認します。実戦では1ターンに最大3個までなので、この練習では4種類目から次のターンの配置例として続けます。</p>
        <TutorialPhaseStrip current="Placement" />

        <p className="tutorial-turn-practice">練習中：第{Math.floor(stepIndex / 3) + 1}ターン目の配置例（このターン {stepIndex % 3 + 1}個目）</p>

        <div className="tutorial-piece-progress" aria-label={`5種類中${stepIndex + 1}種類目`}>
          {STEPS.map((entry, index) => <span key={entry.kind} className={index === stepIndex ? 'is-current' : index < stepIndex ? 'is-done' : ''}>{index + 1}</span>)}
        </div>

        <div className="tutorial-placement-layout tutorial-piece-layout">
          <div>
            <div className="tutorial-board-wrap">
              <HexBoard
                board={board}
                currentTurn={1}
                highlightedCoords={placementCandidates}
                selectedCoord={placedThisStep?.coord}
                attackEvents={attackEvents}
                markers={markers}
                onTileLeftClick={(coord, tile) => {
                  if (markerMode) {
                    toggleMarker(coord)
                  } else if (tile.can_cancel) {
                    setPlacedPieces((current) => current.filter((piece) => piece.step !== stepIndex))
                    setShowAttackDemo(false)
                  } else {
                    placeAt(coord)
                  }
                }}
              />
            </div>
            <div className="tutorial-piece-controls" aria-label="盤面操作">
              <button type="button" aria-pressed={markerMode} onClick={() => setMarkerMode((current) => !current)}>
                {markerMode ? '● マーカーモード中' : '● マーカーを使う'}
              </button>
              <span>配置する駒：{step.name}</span>
            </div>
          </div>

          <aside className="tutorial-placement-card tutorial-piece-card">
            <span className="tutorial-side-label">駒フェーズ　/　配置例</span>
            <div className="tutorial-piece-heading">
              <span className="tutorial-piece-motif" style={{ borderColor: step.color, color: step.color }}>{step.motif}</span>
              <h2>{step.name}</h2>
            </div>
            <p>{step.description}</p>
            {!isPlaced && <p className="tutorial-place-prompt">赤く光る配置候補をクリックしてください。配置範囲：{step.rangeLabel}</p>}
            {isPlaced && <p className="tutorial-cancel-prompt">確定前に置き直す場合は、盤面の自分の仮置き駒をもう一度クリックします。</p>}
            {isPlaced && (
              <div className="tutorial-effect-panel">
                <strong>配置すると</strong>
                <p>{step.effect}</p>
                {step.synergy && <div className="tutorial-synergy-note"><b>シナジー</b><span>{step.synergy}</span></div>}
                {step.kind === 'Attack' && (
                  <>
                    {!showAttackDemo ? (
                      <button className="tutorial-effect-button" type="button" onClick={() => setShowAttackDemo(true)}>攻撃命中後のマスを見る</button>
                    ) : (
                      <div className="tutorial-immobile-demo" aria-live="polite">
                        <span>相手駒に命中</span><b aria-hidden="true">→</b><span className="is-destroyed">駒が破壊</span><b aria-hidden="true">→</b><span className="is-immobile">不動タイル<br /><small>次のターン中は配置不可</small></span>
                      </div>
                    )}
                    <p className="tutorial-immobile-note"><b>不動タイル</b>：駒が破壊されたマスです。次のターンが終わるまで、新しい駒を置けません。</p>
                  </>
                )}
                {step.kind === 'DDoS' && <div className="tutorial-attack-value"><span>攻撃回数への換算</span><b>× 2</b></div>}
                {step.kind === 'Trojan' && <div className="tutorial-attack-value"><span>ランサムウェア4個が隣接</span><b>＋ 4回</b></div>}
              </div>
            )}
            {isPlaced && (
              <button className="tutorial-next-piece" type="button" onClick={nextStep}>
                {stepIndex === STEPS.length - 1 ? '駒を確定してフラッグフェーズへ' : `次へ：${STEPS[stepIndex + 1].name}`} <span aria-hidden="true">→</span>
              </button>
            )}
          </aside>
        </div>
        <footer className="tutorial-footer">
          <span>{stepIndex + 1} / 5　駒の特徴</span>
          <span>配置範囲：{step.rangeLabel}</span>
        </footer>
      </section>
    </main>
  )
}
