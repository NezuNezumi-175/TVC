import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type { Coord } from '../../types/hexGame'
import { axialToPixel, generateAllCoords, getBoardViewBox, hexPolygonPoints } from '../../features/hex-board/hexMath'
import './TutorialPage.css'

const HEX_RADIUS = 30
const DEFAULT_ATTACKER: Coord = { q: 5, r: 0 }
const DEFAULT_BACKUPS: Coord[] = [{ q: -2, r: 0 }, { q: 2, r: 0 }, { q: 0, r: -2 }]

type ScanEntry = { center: Coord; count: number }

function distance(a: Coord, b: Coord) {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2
}

function sameCoord(a: Coord, b: Coord) {
  return a.q === b.q && a.r === b.r
}

export default function TutorialInitialScanPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const isCompany = searchParams.get('side') === 'company'
  const routeState = location.state as { attackerCoord?: Coord; backups?: Coord[] } | null
  const attackerCoord = routeState?.attackerCoord ?? DEFAULT_ATTACKER
  const backups = routeState?.backups ?? DEFAULT_BACKUPS
  const [scans, setScans] = useState<ScanEntry[]>([])
  const coords = generateAllCoords()
  const lastScan = scans[scans.length - 1]

  const scanAt = (center: Coord) => {
    if (scans.length >= 3) return
    const count = [attackerCoord, ...backups].filter((piece) => distance(center, piece) === 1).length
    setScans((current) => [...current, { center, count }])
  }

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate(isCompany ? '/tutorial/company/placement' : '/tutorial/cracker/placement')}>← 初期配置へ戻る</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>チュートリアルをスキップ ↗</button>
      </header>
      <section className="tutorial-content tutorial-placement-content" aria-labelledby="initial-scan-title">
        <p className="tutorial-eyebrow">TUTORIAL　/　05　·　INITIAL SCAN</p>
        <h1 id="initial-scan-title">{isCompany ? 'カンパニー側の初期探知' : 'クラッカー側の初期探知'}</h1>
        <p className="tutorial-lead">初期配置が終わると、{isCompany ? 'カンパニー側' : 'クラッカー側'}は探知を行えます。マスを選ぶと、その周囲6マスにある駒の合計数がわかります。駒の種類や位置まではわからず、探知は3回までです。</p>
        <div className="tutorial-placement-layout">
          <div className="tutorial-board-wrap">
            <svg className="tutorial-board" viewBox={getBoardViewBox(HEX_RADIUS)} role="img" aria-label="マスをクリックして周辺の駒数を探知する盤面">
              {coords.map((coord) => {
                const point = axialToPixel(coord, HEX_RADIUS)
                const core = coord.q === 0 && coord.r === 0
                const isAttacker = sameCoord(attackerCoord, coord)
                const backupIndex = backups.findIndex((piece) => sameCoord(piece, coord))
                const isCenter = scans.some((entry) => sameCoord(entry.center, coord))
                const inScanArea = lastScan !== undefined && distance(lastScan.center, coord) === 1
                const latestResult = [...scans].reverse().find((entry) => sameCoord(entry.center, coord))
                return (
                  <g key={`${coord.q},${coord.r}`} className="tutorial-scan-tile" onClick={() => scanAt(coord)} role="button" tabIndex={0} onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      scanAt(coord)
                    }
                  }} aria-label={`探知するマス ${coord.q}, ${coord.r}`}>
                    <polygon points={hexPolygonPoints(point, HEX_RADIUS)} className={`tutorial-hex${inScanArea ? ' is-scan-area' : ''}${isCenter ? ' is-scan-center' : ''}`} />
                    {core && <text x={point.x} y={point.y + 4} className="tutorial-core-label">CORE</text>}
                    {!isCompany && isAttacker && <g className="tutorial-piece tutorial-piece-attacker"><circle cx={point.x} cy={point.y} r="13" /><text x={point.x} y={point.y + 4}>分</text></g>}
                    {isCompany && backupIndex >= 0 && <g className="tutorial-piece tutorial-piece-backup"><circle cx={point.x} cy={point.y} r="13" /><text x={point.x} y={point.y + 4}>BK</text></g>}
                    {latestResult && <g className="tutorial-scan-count"><circle cx={point.x + 15} cy={point.y - 14} r="9" /><text x={point.x + 15} y={point.y - 11}>{latestResult.count}</text></g>}
                  </g>
                )
              })}
            </svg>
          </div>
          <aside className="tutorial-placement-card tutorial-scan-card">
            <span className={`tutorial-side-label${isCompany ? ' tutorial-side-label-company' : ''}`}>{isCompany ? 'COMPANY' : 'CRACKER'}　/　SCAN</span>
            <h2>探知 {scans.length} / 3</h2>
            <p>{lastScan ? `選んだマスの周囲には、合計 ${lastScan.count} 個の駒があります。` : '調べたいマスをクリックしてください。青く囲まれた範囲が探知対象です。'}</p>
            <div className="tutorial-outer-key tutorial-scan-key"><i aria-hidden="true" /> 周囲6マスの探知範囲</div>
            {scans.length > 0 && (
              <ol className="tutorial-scan-history" aria-label="探知結果">
                {scans.map((scan, index) => <li key={`${scan.center.q},${scan.center.r}-${index}`}>探知 {index + 1}：周囲に {scan.count} 個</li>)}
              </ol>
            )}
            {scans.length >= 3 && <p className="tutorial-scan-complete">初期探知を3回行いました。</p>}
          </aside>
        </div>
        <footer className="tutorial-footer">
          <span>05　初期探知</span>
          <button type="button" onClick={() => isCompany
            ? navigate('/tutorial/company/pieces', { state: { attackerCoord, backups } })
            : navigate('/tutorial/cracker/pieces', { state: { attackerCoord, backups } })}>
            {isCompany
              ? scans.length >= 3 ? '次へ：カンパニー側の駒を配置' : '探知を飛ばして駒の配置へ'
              : scans.length >= 3 ? '次へ：クラッカー側の駒を配置' : '探知を飛ばして駒の配置へ'} <span aria-hidden="true">→</span>
          </button>
        </footer>
      </section>
    </main>
  )
}
