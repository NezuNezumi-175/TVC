import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type { Coord } from '../../types/hexGame'
import { generateAllCoords } from '../../features/hex-board/hexMath'
import HexBoard from '../../features/hex-board/hexBoard'
import { hexDistance, makeTutorialBoard } from './tutorialBoard'
import TutorialPhaseStrip from './TutorialPhaseStrip'
import './TutorialPage.css'

const DEFAULT_ATTACKER: Coord = { q: 5, r: 0 }
const DEFAULT_BACKUPS: Coord[] = [{ q: -2, r: 0 }, { q: 2, r: 0 }, { q: 0, r: -2 }]

type ScanEntry = { center: Coord; count: number }

export default function TutorialInitialScanPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const isCompany = searchParams.get('side') === 'company'
  const side = isCompany ? 'company' : 'cracker'
  const routeState = location.state as { attackerCoord?: Coord; backups?: Coord[] } | null
  const attackerCoord = routeState?.attackerCoord ?? DEFAULT_ATTACKER
  const backups = routeState?.backups ?? DEFAULT_BACKUPS
  const [scans, setScans] = useState<ScanEntry[]>([])
  const coords = generateAllCoords()
  const lastScan = scans[scans.length - 1]
  const ownPieces = isCompany
    ? backups.map((coord) => ({ kind: 'Backup' as const, coord }))
    : [{ kind: 'Distributed' as const, coord: attackerCoord }]
  const board = makeTutorialBoard(ownPieces)
  const scanAreaCoords = lastScan
    ? coords.filter((coord) => hexDistance(lastScan.center, coord) === 1)
    : []

  const scanAt = (center: Coord) => {
    if (scans.length >= 3) return
    const count = [attackerCoord, ...backups].filter((piece) => hexDistance(center, piece) === 1).length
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
        <p className="tutorial-lead">初期配置のあと、{isCompany ? 'カンパニー側' : 'クラッカー側'}は初期探知を行います。マスを選ぶと周囲6マスにある駒の合計数がわかります。種類や位置まではわからず、各ターンの探知は最大3回です。</p>
        <TutorialPhaseStrip current="Scan" />
        <div className="tutorial-placement-layout">
          <div className="tutorial-board-wrap">
            <HexBoard
              board={board}
              currentTurn={0}
              selectedCoord={lastScan?.center}
              scanAreaCoords={scanAreaCoords}
              scanRecords={scans.map((scan) => ({ turn: 0, result: scan }))}
              onTileLeftClick={(coord) => scanAt(coord)}
            />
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
              : scans.length >= 3 ? '探知を終えて駒フェーズへ' : '探知を飛ばして駒フェーズへ'} <span aria-hidden="true">→</span>
          </button>
        </footer>
      </section>
    </main>
  )
}
