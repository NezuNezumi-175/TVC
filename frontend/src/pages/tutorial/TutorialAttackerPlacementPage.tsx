import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Coord } from '../../types/hexGame'
import { generateAllCoords, isOuterRing } from '../../features/hex-board/hexMath'
import HexBoard from '../../features/hex-board/hexBoard'
import { makeTutorialBoard } from './tutorialBoard'
import './TutorialPage.css'

export default function TutorialAttackerPlacementPage() {
  const navigate = useNavigate()
  const [placed, setPlaced] = useState<Coord | null>(null)
  const coords = generateAllCoords()
  const candidates = placed ? [] : coords.filter(isOuterRing)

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
            <HexBoard
              board={makeTutorialBoard(placed ? [{ kind: 'Distributed', coord: placed }] : [])}
              selectedCoord={placed}
              highlightedCoords={candidates}
              onTileLeftClick={(coord) => { if (!placed && isOuterRing(coord)) setPlaced(coord) }}
            />
          </div>
          <aside className="tutorial-placement-card">
            <span className="tutorial-side-label">ATTACKER　/　DISTRIBUTED</span>
            <h2>{placed ? '配置できました' : '外周のマスを選ぶ'}</h2>
            <p>{placed ? '分散駒が盤面の外周に置かれました。実際の対戦でも、最初の駒は外周から選びます。' : '外側で光っているマスなら、どこを選んでも大丈夫です。盤の中央や内側には置けません。'}</p>
            <div className="tutorial-outer-key"><i aria-hidden="true" /> 配置できる外周</div>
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
