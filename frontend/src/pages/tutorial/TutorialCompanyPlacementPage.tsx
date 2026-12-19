import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { Coord } from '../../types/hexGame'
import { axialToPixel, generateAllCoords, getBoardViewBox, hexPolygonPoints, isOuterRing } from '../../features/hex-board/hexMath'
import './TutorialPage.css'

const HEX_RADIUS = 30
const DEFAULT_ATTACKER_COORD: Coord = { q: 5, r: 0 }
const DEFAULT_BACKUPS: Coord[] = [{ q: -2, r: 0 }, { q: 2, r: 0 }, { q: 0, r: -2 }]

function isSameCoord(a: Coord, b: Coord) {
  return a.q === b.q && a.r === b.r
}

export default function TutorialCompanyPlacementPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const routeState = location.state as { attackerCoord?: Coord } | null
  const attackerCoord = routeState?.attackerCoord ?? DEFAULT_ATTACKER_COORD
  const [backups, setBackups] = useState<Coord[]>([])
  const coords = generateAllCoords()
  const complete = backups.length === 3

  const toggleBackup = (coord: Coord) => {
    if (isOuterRing(coord) || (coord.q === 0 && coord.r === 0)) return
    setBackups((current) => {
      const existingIndex = current.findIndex((placed) => isSameCoord(placed, coord))
      if (existingIndex >= 0) return current.filter((_, index) => index !== existingIndex)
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
            <svg className="tutorial-board" viewBox={getBoardViewBox(HEX_RADIUS)} role="img" aria-label="内側のマスを選んでバックアップ駒を配置する盤面">
              {coords.map((coord) => {
                const point = axialToPixel(coord, HEX_RADIUS)
                const outer = isOuterRing(coord)
                const core = coord.q === 0 && coord.r === 0
                const isAttacker = isSameCoord(attackerCoord, coord)
                const backupIndex = backups.findIndex((placed) => isSameCoord(placed, coord))
                const available = !outer && !core && !isAttacker
                return (
                  <g
                    key={`${coord.q},${coord.r}`}
                    className={available && !complete ? 'tutorial-inner-tile' : undefined}
                    onClick={() => available && toggleBackup(coord)}
                    role={available ? 'button' : undefined}
                    tabIndex={available ? 0 : undefined}
                    onKeyDown={(event) => {
                      if (available && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault()
                        toggleBackup(coord)
                      }
                    }}
                    aria-label={available ? `配置可能な内側のマス ${coord.q}, ${coord.r}` : undefined}
                  >
                    <polygon points={hexPolygonPoints(point, HEX_RADIUS)} className={`tutorial-hex${available ? ' is-inner' : ''}${isAttacker ? ' is-placed' : ''}`} />
                    {core && <text x={point.x} y={point.y + 4} className="tutorial-core-label">CORE</text>}
                    {isAttacker && <g className="tutorial-piece tutorial-piece-attacker"><circle cx={point.x} cy={point.y} r="13" /><text x={point.x} y={point.y + 4}>分</text></g>}
                    {backupIndex >= 0 && <g className="tutorial-piece tutorial-piece-backup"><circle cx={point.x} cy={point.y} r="13" /><text x={point.x} y={point.y + 4}>BK</text></g>}
                  </g>
                )
              })}
            </svg>
          </div>
          <aside className="tutorial-placement-card">
            <span className="tutorial-side-label tutorial-side-label-company">COMPANY　/　BACKUP</span>
            <h2>{complete ? '初期配置完了' : `バックアップ ${backups.length} / 3`}</h2>
            <p>{complete ? '3個のバックアップ駒を置けました。バックアップ駒が残っている間、核サーバーは攻撃から守られます。' : '内側の空いているマスをクリックして配置します。置いた駒をもう一度クリックすると取り消せます。'}</p>
            <div className="tutorial-outer-key"><i aria-hidden="true" /> 配置できる内側</div>
            {backups.length > 0 && <button className="tutorial-placement-reset" type="button" onClick={() => setBackups([])}>配置をやり直す</button>}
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
