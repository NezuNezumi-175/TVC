import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Coord } from '../../types/hexGame'
import { axialToPixel, generateAllCoords, getBoardViewBox, hexPolygonPoints, isOuterRing } from '../../features/hex-board/hexMath'
import './TutorialPage.css'

const HEX_RADIUS = 30

export default function TutorialAttackerPlacementPage() {
  const navigate = useNavigate()
  const [placed, setPlaced] = useState<Coord | null>(null)
  const coords = generateAllCoords()
  const outerCount = coords.filter((coord) => isOuterRing(coord)).length

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate('/tutorial/flow?side=cracker')}>← 流れの目次</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>チュートリアルをスキップ ↗</button>
      </header>
      <section className="tutorial-content tutorial-placement-content" aria-labelledby="placement-title">
        <p className="tutorial-eyebrow">TUTORIAL　/　03　·　INITIAL SETUP</p>
        <h1 id="placement-title">クラッカー側の最初の配置</h1>
        <p className="tutorial-lead">最初に、クラッカー側の攻撃開始地点を決めるために分散駒を1個置きます。置けるのは盤面の一番外側です。光っている外周のマスをクリックしてください。</p>
        <div className="tutorial-placement-layout">
          <div className="tutorial-board-wrap">
            <svg className="tutorial-board" viewBox={getBoardViewBox(HEX_RADIUS)} role="img" aria-label="外周が光っている六角形のゲーム盤">
              {coords.map((coord) => {
                const point = axialToPixel(coord, HEX_RADIUS)
                const outer = isOuterRing(coord)
                const isPlaced = placed?.q === coord.q && placed?.r === coord.r
                return (
                  <g
                    key={`${coord.q},${coord.r}`}
                    className={outer && !placed ? 'tutorial-outer-tile' : undefined}
                    onClick={() => outer && setPlaced(coord)}
                    role={outer ? 'button' : undefined}
                    tabIndex={outer ? 0 : undefined}
                    onKeyDown={(event) => {
                      if (outer && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault()
                        setPlaced(coord)
                      }
                    }}
                    aria-label={outer ? `外周のマス ${coord.q}, ${coord.r}` : undefined}
                  >
                    <polygon points={hexPolygonPoints(point, HEX_RADIUS)} className={`tutorial-hex${outer ? ' is-outer' : ''}${isPlaced ? ' is-placed' : ''}`} />
                    {coord.q === 0 && coord.r === 0 && <text x={point.x} y={point.y + 4} className="tutorial-core-label">CORE</text>}
                    {isPlaced && <g className="tutorial-piece"><circle cx={point.x} cy={point.y} r="13" /><text x={point.x} y={point.y + 4}>分</text></g>}
                  </g>
                )
              })}
            </svg>
          </div>
          <aside className="tutorial-placement-card">
            <span className="tutorial-side-label">ATTACKER　/　DISTRIBUTED</span>
            <h2>{placed ? '配置できました' : '外周のマスを選ぶ'}</h2>
            <p>{placed ? '分散駒が盤面の外周に置かれました。実際の対戦でも、最初の駒は外周から選びます。' : '外側で光っているマスなら、どこを選んでも大丈夫です。盤の中央や内側には置けません。'}</p>
            {!placed && <div className="tutorial-outer-key tutorial-placement-available-key"><i aria-hidden="true" /> 赤く光る外周 {outerCount} マスから1つ選べます</div>}
            {placed && <button className="tutorial-placement-reset" type="button" onClick={() => setPlaced(null)}>置き直す</button>}
          </aside>
        </div>
        <footer className="tutorial-footer">
          <span>03　初期配置</span>
          <button type="button" onClick={() => navigate('/tutorial/initial-scan?side=cracker', { state: { attackerCoord: placed ?? { q: 5, r: 0 } } })}>
            {placed ? '次へ：クラッカー側の初期探知' : 'この手順を飛ばして次へ'} <span aria-hidden="true">→</span>
          </button>
        </footer>
      </section>
    </main>
  )
}
