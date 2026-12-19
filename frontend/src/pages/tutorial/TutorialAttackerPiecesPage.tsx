import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { Coord, PieceKind } from '../../types/hexGame'
import { axialToPixel, generateAllCoords, getBoardViewBox, hexPolygonPoints, isOuterRing } from '../../features/hex-board/hexMath'
import './TutorialPage.css'

const HEX_RADIUS = 30
const DEFAULT_ATTACKER: Coord = { q: 5, r: 0 }

type PieceStep = {
  kind: PieceKind
  name: string
  turn: number
  range: number
  rangeLabel: string
  description: string
  effect: string
  synergy?: string
  short: string
  color: string
}

const STEPS: PieceStep[] = [
  {
    kind: 'Distributed', name: '分散駒（ワーム）', turn: 1, range: 1, rangeLabel: '自分の駒の隣',
    description: '自分の駒に隣接して配置し、そこを新しい足場として攻撃側の配置範囲を広げる駒です。',
    effect: '攻撃回数には加算されません。隣接する自分の駒を増やし、次の駒を置ける場所を広げます。',
    synergy: 'ワーム→ランサムウェア→トロイの木馬を一直線に並べると＋2回。ワーム→トロイの木馬→ランサムウェア→DDoSなら＋3回。', short: '分', color: '#f97316',
  },
  {
    kind: 'Anonymous', name: '匿名駒（スパイウェア）', turn: 1, range: 1, rangeLabel: '自分の駒の隣',
    description: '相手に正体を知られにくい駒です。自分の駒に隣接するマスへ配置します。',
    effect: '匿名駒の周辺をカンパニー側が初めて探知した1回だけ、駒数に含まれません。攻撃回数には加算されません。',
    synergy: 'スパイウェア→トロイの木馬→ランサムウェアを一直線に並べると＋2回。', short: '匿', color: '#a855f7',
  },
  {
    kind: 'Attack', name: 'ランサムウェア', turn: 1, range: 1, rangeLabel: '自分の駒の隣',
    description: '相手の駒を攻撃する基本の攻撃駒です。自分の駒に隣接するマスへ置きます。',
    effect: '攻撃回数に1回分加算されます。攻撃が相手の駒に命中すると、その駒を破壊し、あったマスは次のターンの間だけ不動タイルになります。',
    synergy: 'スパイウェア→トロイの木馬→ランサムウェア、またはワーム→ランサムウェア→トロイの木馬を一直線に並べると＋2回。ワーム→トロイの木馬→ランサムウェア→DDoSなら＋3回。', short: '攻', color: '#ef4444',
  },
  {
    kind: 'DDoS', name: 'DDoS駒', turn: 2, range: 1, rangeLabel: '自分の駒の隣',
    description: '一つで大きな攻撃力を持つ駒です。自分の駒に隣接するマスへ配置できます。',
    effect: '攻撃回数に2回分加算されます。ゲーム中に置けるのは合計3個までで、1ターンに置けるのは1個です。',
    synergy: 'ワーム→トロイの木馬→ランサムウェア→DDoSを一直線に並べると、さらに＋3回。', short: 'D', color: '#dc2626',
  },
  {
    kind: 'Trojan', name: 'トロイの木馬', turn: 3, range: 2, rangeLabel: '自分の駒から2マス以内',
    description: '自分の駒から2マス以内なら、隣接していないマスにも置けます。配置できる範囲を飛び越えて広げられます。',
    effect: '単体では攻撃回数に加算されません。隣接するランサムウェアが4個になると、攻撃回数が追加で4回分加算されます。配置後は次のターンを空ける必要があります。',
    synergy: 'スパイウェア→トロイの木馬→ランサムウェア、またはワーム→ランサムウェア→トロイの木馬を一直線に並べると＋2回。', short: 'T', color: '#b91c1c',
  },
]

type PlacedPiece = { kind: PieceKind; coord: Coord; step: number }

function distance(a: Coord, b: Coord) {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2
}

function sameCoord(a: Coord, b: Coord) {
  return a.q === b.q && a.r === b.r
}

export default function TutorialAttackerPiecesPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const routeState = location.state as { attackerCoord?: Coord } | null
  const attackerCoord = routeState?.attackerCoord ?? DEFAULT_ATTACKER
  const [stepIndex, setStepIndex] = useState(0)
  const [placedPieces, setPlacedPieces] = useState<PlacedPiece[]>([])
  const [showAttackDemo, setShowAttackDemo] = useState(false)
  const coords = generateAllCoords()
  const step = STEPS[stepIndex]
  const placedThisStep = placedPieces.find((piece) => piece.step === stepIndex)
  const ownPieces = [
    { kind: 'Distributed' as PieceKind, coord: attackerCoord },
    ...placedPieces.map(({ kind, coord }) => ({ kind, coord })),
  ]
  const isPlaced = Boolean(placedThisStep)

  const canPlaceAt = (coord: Coord) => {
    if (placedThisStep || (coord.q === 0 && coord.r === 0)) return false
    if (ownPieces.some((piece) => sameCoord(piece.coord, coord))) return false
    return ownPieces.some((piece) => distance(piece.coord, coord) <= step.range)
  }

  const placeAt = (coord: Coord) => {
    if (!canPlaceAt(coord)) return
    setPlacedPieces((current) => [...current, { kind: step.kind, coord, step: stepIndex }])
    setShowAttackDemo(false)
  }

  const nextStep = () => {
    if (stepIndex >= STEPS.length - 1) {
      navigate('/tutorial/flow?side=cracker')
      return
    }
    setStepIndex((current) => current + 1)
    setShowAttackDemo(false)
  }

  const pieceInfo = (kind: PieceKind) => STEPS.find((entry) => entry.kind === kind)!

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate('/tutorial/initial-scan?side=cracker', { state: { attackerCoord } })}>← 初期探知へ戻る</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>チュートリアルをスキップ ↗</button>
      </header>
      <section className="tutorial-content tutorial-piece-content" aria-labelledby="attacker-pieces-title">
        <p className="tutorial-eyebrow">CRACKER　/　PIECE GUIDE　·　{String(stepIndex + 1).padStart(2, '0')} / 05</p>
        <h1 id="attacker-pieces-title">クラッカー側の駒を配置する</h1>
        <p className="tutorial-lead">一種類ずつ盤面に置き、配置範囲と効果を確認します。</p>

        <div className="tutorial-piece-progress" aria-label={`5種類中${stepIndex + 1}種類目`}>
          {STEPS.map((entry, index) => <span key={entry.kind} className={index === stepIndex ? 'is-current' : index < stepIndex ? 'is-done' : ''}>{index + 1}</span>)}
        </div>

        <div className="tutorial-placement-layout tutorial-piece-layout">
          <div>
            <div className="tutorial-board-wrap">
              <svg className="tutorial-board" viewBox={getBoardViewBox(HEX_RADIUS)} role="img" aria-label="自分の駒の近くに選択中の駒を配置する盤面">
                {coords.map((coord) => {
                  const point = axialToPixel(coord, HEX_RADIUS)
                  const core = coord.q === 0 && coord.r === 0
                  const isStart = sameCoord(attackerCoord, coord)
                  const placedPiece = placedPieces.find((piece) => sameCoord(piece.coord, coord))
                  const valid = canPlaceAt(coord)
                  const info = placedPiece ? pieceInfo(placedPiece.kind) : null
                  const tileClass = [
                    'tutorial-hex',
                    isOuterRing(coord) ? 'is-outer' : '',
                    valid ? 'is-piece-range' : '',
                    isStart ? 'is-placed' : '',
                  ].filter(Boolean).join(' ')
                  return (
                    <g key={`${coord.q},${coord.r}`} className={valid ? 'tutorial-piece-target' : undefined} onClick={() => placeAt(coord)} role={valid ? 'button' : undefined} tabIndex={valid ? 0 : undefined} onKeyDown={(event) => {
                      if (valid && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault()
                        placeAt(coord)
                      }
                    }}>
                      <polygon points={hexPolygonPoints(point, HEX_RADIUS)} className={tileClass} />
                      {core && <text x={point.x} y={point.y + 4} className="tutorial-core-label">CORE</text>}
                      {isStart && <g className="tutorial-piece tutorial-piece-attacker"><circle cx={point.x} cy={point.y} r="13" /><text x={point.x} y={point.y + 4}>分</text></g>}
                      {info && <g className="tutorial-piece" style={{ color: info.color }}><circle cx={point.x} cy={point.y} r="13" fill={info.color} /><text x={point.x} y={point.y + 4}>{info.short}</text></g>}
                    </g>
                  )
                })}
              </svg>
            </div>
            <div className="tutorial-piece-controls" aria-label="盤面操作">
              <button type="button" disabled>フラッグ</button>
              <button type="button" disabled>マーカー</button>
              <span>配置する駒：{step.name}</span>
            </div>
          </div>

          <aside className="tutorial-placement-card tutorial-piece-card">
            <span className="tutorial-side-label">TURN {step.turn || 'SETUP'}　/　{step.name}</span>
            <h2>{step.name}</h2>
            <p>{step.description}</p>
            {!isPlaced && <p className="tutorial-place-prompt">光っているマスをクリックして配置してください。配置範囲は「{step.rangeLabel}」です。</p>}
            {isPlaced && (
              <div className="tutorial-effect-panel">
                <strong>配置すると</strong>
                <p>{step.effect}</p>
                {step.synergy && <div className="tutorial-synergy-note"><b>シナジー（組み合わせボーナス）</b><span className="tutorial-synergy-definition">特定の駒を隣り合う一直線に並べると、攻撃回数が追加される仕組みです。矢印は並べる順番を表します。</span><span>{step.synergy}</span></div>}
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
                {stepIndex === STEPS.length - 1 ? 'クラッカー側の駒を確認した' : `次へ：${STEPS[stepIndex + 1].name}`} <span aria-hidden="true">→</span>
              </button>
            )}
            {!isPlaced && (
              <button className="tutorial-skip-piece" type="button" onClick={nextStep}>
                {stepIndex === STEPS.length - 1 ? 'この説明を飛ばしてフラッグへ' : 'この駒の説明を飛ばす'} <span aria-hidden="true">→</span>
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
