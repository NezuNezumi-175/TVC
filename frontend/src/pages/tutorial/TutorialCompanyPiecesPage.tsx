import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { Coord, PieceKind } from '../../types/hexGame'
import { axialToPixel, generateAllCoords, getBoardViewBox, hexPolygonPoints } from '../../features/hex-board/hexMath'
import './TutorialPage.css'

const HEX_RADIUS = 30
const DEFAULT_BACKUPS: Coord[] = [{ q: -2, r: 0 }, { q: 2, r: 0 }, { q: 0, r: -2 }]

type CompanyStep = {
  kind: PieceKind
  name: string
  turn: number
  description: string
  effect: string
  synergy?: string
  short: string
  color: string
  scrubberNeighborOnly?: boolean
}

const STEPS: CompanyStep[] = [
  {
    kind: 'Vpn', name: 'EDR（VPN駒）', turn: 1,
    description: 'カンパニー側の足場を広げる基本の防衛駒です。自分の駒に隣接するマスへ置きます。',
    effect: '単体ではバリアや攻撃回数を増やしません。自分の駒として、次の駒を置ける場所を広げます。',
    short: 'VPN', color: '#0ea5e9',
  },
  {
    kind: 'DDoSScrubbing', name: 'DDoSスクラビング', turn: 1,
    description: 'クラッカー側のランサムウェアやDDoSを除去する防衛駒です。自分の駒に隣接して配置します。',
    effect: '両陣営が行動を確定した後、隣接するランサムウェアとDDoSを取り除きます。取り除かれたマスは不動タイルにならず、通常どおり再配置できます。',
    synergy: '隣接するFWが2個以上になると連携が成立します。この駒と隣接するFWの周囲にいるカンパニー側の駒へ、バリア強度2を付与します。',
    short: 'DS', color: '#14b8a6',
  },
  {
    kind: 'FW', name: 'FW（連携用1個目）', turn: 1,
    description: '隣接する自分の駒を攻撃から守るファイアウォールです。この練習ではスクラビング駒の隣に置き、連携を準備します。',
    effect: '両陣営の行動確定後、隣接するカンパニー側の駒が受ける攻撃を1回防ぐバリアを付与します。空きマスにはバリアを付与しません。',
    synergy: 'スクラビング駒の隣にFWをもう1個置くと、DDoSスクラビングとの連携が成立します。',
    short: 'FW', color: '#64748b', scrubberNeighborOnly: true,
  },
  {
    kind: 'FW', name: 'FW（連携用2個目）', turn: 2,
    description: '2個目のFWを配置し、DDoSスクラビングとの連携を試します。黄色く光る候補から、スクラビング駒に隣接するマスを選びます。',
    effect: 'FW同士の保護は重なります。スクラビング駒と隣接するFWが合計2個以上なら、連携によってそれらの周囲のカンパニー側の駒へバリア強度2が付与されます。',
    synergy: 'DDoSスクラビング＋隣接するFW2個以上。両陣営の確定後に連携効果が反映されます。',
    short: 'FW', color: '#64748b', scrubberNeighborOnly: true,
  },
  {
    kind: 'Secure', name: '通信解析（Secure）', turn: 2,
    description: '配置した位置を中心に、定期的な探知を行う駒です。自分の駒に隣接して配置します。',
    effect: '3ターンごとに周囲6マスの駒数を自動で探知し、結果はカンパニー側の探知履歴に記録されます。',
    short: '探', color: '#06b6d4',
  },
  {
    kind: 'AntiVirus', name: '逆探知（アンチウイルス）', turn: 2,
    description: '防衛網から反撃する駒です。自分の駒に隣接するマスへ配置します。',
    effect: '1個につき攻撃回数が1回増えます。攻撃先はフラッグで指定します。1ターンに置けるのは1個までです。',
    short: '防', color: '#10b981',
  },
]

type PlacedPiece = { kind: PieceKind; coord: Coord; step: number }

function distance(a: Coord, b: Coord) {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2
}

function sameCoord(a: Coord, b: Coord) {
  return a.q === b.q && a.r === b.r
}

export default function TutorialCompanyPiecesPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const routeState = location.state as { attackerCoord?: Coord; backups?: Coord[] } | null
  const backups = routeState?.backups ?? DEFAULT_BACKUPS
  const [stepIndex, setStepIndex] = useState(0)
  const [placedPieces, setPlacedPieces] = useState<PlacedPiece[]>([])
  const coords = generateAllCoords()
  const step = STEPS[stepIndex]
  const placedThisStep = placedPieces.find((piece) => piece.step === stepIndex)
  const ownPieces = [
    ...backups.map((coord) => ({ kind: 'Backup' as PieceKind, coord })),
    ...placedPieces.map(({ kind, coord }) => ({ kind, coord })),
  ]

  const canPlaceAt = (coord: Coord) => {
    if (placedThisStep || (coord.q === 0 && coord.r === 0)) return false
    if (ownPieces.some((piece) => sameCoord(piece.coord, coord))) return false
    if (!ownPieces.some((piece) => distance(piece.coord, coord) <= 1)) return false
    if (step.scrubberNeighborOnly) {
      const scrubber = placedPieces.find((piece) => piece.kind === 'DDoSScrubbing')
      if (scrubber && distance(scrubber.coord, coord) !== 1) return false
    }
    return true
  }

  const placeAt = (coord: Coord) => {
    if (!canPlaceAt(coord)) return
    setPlacedPieces((current) => [...current, { kind: step.kind, coord, step: stepIndex }])
  }

  const nextStep = () => {
    if (stepIndex >= STEPS.length - 1) {
      navigate('/tutorial/flag-practice?side=company', { state: routeState })
      return
    }
    setStepIndex((current) => current + 1)
  }

  const pieceInfo = (kind: PieceKind) => STEPS.find((entry) => entry.kind === kind)
  const isPlaced = Boolean(placedThisStep)

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate('/tutorial/initial-scan?side=company', { state: { backups } })}>← 初期探知へ戻る</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>チュートリアルをスキップ ↗</button>
      </header>
      <section className="tutorial-content tutorial-piece-content" aria-labelledby="company-pieces-title">
        <p className="tutorial-eyebrow">COMPANY　/　PIECE GUIDE　·　{String(stepIndex + 1).padStart(2, '0')} / 06</p>
        <h1 id="company-pieces-title">カンパニー側の駒を配置する</h1>
        <p className="tutorial-lead">駒を一種類ずつ盤面に置き、置ける範囲と効果を確認します。実戦では1ターンに最大3個まで配置できます。4個目以降は次のターンの配置例です。</p>

        <div className="tutorial-piece-progress" aria-label={`6手順中${stepIndex + 1}手順目`}>
          {STEPS.map((entry, index) => <span key={`${entry.kind}-${index}`} className={index === stepIndex ? 'is-current' : index < stepIndex ? 'is-done' : ''}>{index + 1}</span>)}
        </div>

        <div className="tutorial-placement-layout tutorial-piece-layout">
          <div>
            <div className="tutorial-board-wrap">
              <svg className="tutorial-board" viewBox={getBoardViewBox(HEX_RADIUS)} role="img" aria-label="バックアップ駒を起点にカンパニー側の駒を配置する盤面">
                {coords.map((coord) => {
                  const point = axialToPixel(coord, HEX_RADIUS)
                  const core = coord.q === 0 && coord.r === 0
                  const backup = backups.some((placed) => sameCoord(placed, coord))
                  const placedPiece = placedPieces.find((piece) => sameCoord(piece.coord, coord))
                  const valid = canPlaceAt(coord)
                  const info = placedPiece ? pieceInfo(placedPiece.kind) : undefined
                  const tileClass = ['tutorial-hex', valid ? 'is-piece-range' : '', backup ? 'is-placed' : ''].filter(Boolean).join(' ')
                  return (
                    <g key={`${coord.q},${coord.r}`} className={valid ? 'tutorial-piece-target' : undefined} onClick={() => placeAt(coord)} role={valid ? 'button' : undefined} tabIndex={valid ? 0 : undefined} onKeyDown={(event) => {
                      if (valid && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault()
                        placeAt(coord)
                      }
                    }}>
                      <polygon points={hexPolygonPoints(point, HEX_RADIUS)} className={tileClass} />
                      {core && <text x={point.x} y={point.y + 4} className="tutorial-core-label">CORE</text>}
                      {backup && <g className="tutorial-piece tutorial-piece-backup"><circle cx={point.x} cy={point.y} r="13" /><text x={point.x} y={point.y + 4}>BK</text></g>}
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

          <aside className="tutorial-placement-card tutorial-piece-card tutorial-company-piece-card">
            <span className="tutorial-side-label tutorial-side-label-company">TURN {step.turn}　/　{step.name}</span>
            <h2>{step.name}</h2>
            <p>{step.description}</p>
            {!isPlaced && <p className="tutorial-place-prompt">黄色く光る候補マスをクリックしてください。配置範囲は「自分の駒の隣」です。</p>}
            {isPlaced && (
              <div className="tutorial-effect-panel">
                <strong>配置すると</strong>
                <p>{step.effect}</p>
                {step.synergy && <div className="tutorial-synergy-note"><b>シナジー（組み合わせ効果）</b><span className="tutorial-synergy-definition">特定の駒を組み合わせると、単体では得られない防御効果が発生します。</span><span>{step.synergy}</span></div>}
              </div>
            )}
            {isPlaced && (
              <button className="tutorial-next-piece" type="button" onClick={nextStep}>
                {stepIndex === STEPS.length - 1 ? 'カンパニー側の駒を確認した' : `次へ：${STEPS[stepIndex + 1].name}`} <span aria-hidden="true">→</span>
              </button>
            )}
            {!isPlaced && (
              <button className="tutorial-skip-piece" type="button" onClick={nextStep}>
                {stepIndex === STEPS.length - 1 ? 'この説明を飛ばして目次へ' : 'この駒の説明を飛ばす'} <span aria-hidden="true">→</span>
              </button>
            )}
          </aside>
        </div>
        <footer className="tutorial-footer">
          <span>{stepIndex + 1} / 6　駒の特徴</span>
          <span>配置範囲：自分の駒の隣</span>
        </footer>
      </section>
    </main>
  )
}
