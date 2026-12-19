import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { Coord } from '../../types/hexGame'
import { generateAllCoords, isOuterRing } from '../../features/hex-board/hexMath'
import HexBoard from '../../features/hex-board/hexBoard'
import { isSameCoord, makeTutorialBoard } from './tutorialBoard'
import './TutorialPage.css'

const DEFAULT_ATTACKER_COORD: Coord = { q: 5, r: 0 }
const DEFAULT_BACKUPS: Coord[] = [{ q: -2, r: 0 }, { q: 2, r: 0 }, { q: 0, r: -2 }]

export default function TutorialCompanyPlacementPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const routeState = location.state as { attackerCoord?: Coord } | null
  const attackerCoord = routeState?.attackerCoord ?? DEFAULT_ATTACKER_COORD
  const [backups, setBackups] = useState<Coord[]>([])
  const coords = generateAllCoords()
  const complete = backups.length === 3
  const candidates = complete ? [] : coords.filter((coord) =>
    !isOuterRing(coord) && !(coord.q === 0 && coord.r === 0) &&
    !backups.some((placed) => isSameCoord(placed, coord)),
  )
  const board = makeTutorialBoard(backups.map((coord) => ({ kind: 'Backup' as const, coord })))

  const toggleBackup = (coord: Coord) => {
    if (isOuterRing(coord) || (coord.q === 0 && coord.r === 0)) return
    setBackups((current) => {
      const existingIndex = current.findIndex((placed) => isSameCoord(placed, coord))
      if (existingIndex >= 0) return current
      if (current.length >= 3) return current
      return [...current, coord]
    })
  }

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate('/tutorial/flow?side=company')}>← 流れの目次</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>チュートリアルをスキップ ↗</button>
      </header>
      <section className="tutorial-content tutorial-placement-content" aria-labelledby="company-placement-title">
        <p className="tutorial-eyebrow">TUTORIAL　/　04　·　INITIAL SETUP</p>
        <h1 id="company-placement-title">カンパニー側の初期配置</h1>
        <p className="tutorial-lead">次に、カンパニー側はバックアップ駒を3個置きます。外周と中央の核サーバーを避けて、光っている内側のマスを3つ選んでください。バックアップ駒がすべて破壊されると、クラッカー側は核サーバーへ攻撃できるようになります。</p>
        <div className="tutorial-placement-layout">
          <div className="tutorial-board-wrap">
            <HexBoard
              board={board}
              highlightedCoords={candidates}
              onTileLeftClick={(coord) => toggleBackup(coord)}
            />
          </div>
          <aside className="tutorial-placement-card">
            <span className="tutorial-side-label tutorial-side-label-company">COMPANY　/　BACKUP</span>
            <h2>{complete ? '初期配置完了' : `バックアップ ${backups.length} / 3`}</h2>
            <p>{complete ? '3個のバックアップ駒を置けました。バックアップ駒が残っている間、核サーバーは攻撃から守られます。' : '光っている内側の空きマスをクリックして配置します。初期配置で置いた駒は取り消せません。'}</p>
            <div className="tutorial-outer-key"><i aria-hidden="true" /> 配置できる内側</div>
          </aside>
        </div>
        <footer className="tutorial-footer">
          <span>04　初期配置</span>
          <button type="button" onClick={() => navigate('/tutorial/initial-scan?side=company', { state: { attackerCoord, backups: complete ? backups : DEFAULT_BACKUPS } })}>
            {complete ? '次へ：カンパニー側の初期探知' : 'この手順を飛ばして次へ'} <span aria-hidden="true">→</span>
          </button>
        </footer>
      </section>
    </main>
  )
}
