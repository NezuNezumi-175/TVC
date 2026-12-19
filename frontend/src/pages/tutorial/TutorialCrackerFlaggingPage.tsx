import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { AttackEvent, Coord, PieceKind } from '../../types/hexGame'
import HexBoard from '../../features/hex-board/hexBoard'
import { isSameCoord, makeTutorialBoard, tutorialAttackerAttackCount } from './tutorialBoard'
import TutorialPhaseStrip from './TutorialPhaseStrip'
import './TutorialPage.css'

const DEFAULT_ATTACKER: Coord = { q: 5, r: 0 }
const DEFAULT_BACKUPS: Coord[] = [{ q: -2, r: 0 }, { q: 2, r: 0 }, { q: 0, r: -2 }]
type TutorialPlacedPiece = { kind: PieceKind; coord: Coord; step: number }

export default function TutorialCrackerFlaggingPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const routeState = location.state as { attackerCoord?: Coord; backups?: Coord[]; placedPieces?: TutorialPlacedPiece[] } | null
  const attackerCoord = routeState?.attackerCoord ?? DEFAULT_ATTACKER
  const backups = routeState?.backups ?? DEFAULT_BACKUPS
  const placedPieces = routeState?.placedPieces ?? []
  const [flags, setFlags] = useState<Coord[]>([])
  const [markers, setMarkers] = useState<Coord[]>([])
  const [markerMode, setMarkerMode] = useState(false)
  const [attacksResolved, setAttacksResolved] = useState(false)
  const pieces = [
    { kind: 'Distributed' as PieceKind, coord: attackerCoord },
    ...placedPieces.map(({ kind, coord }) => ({ kind, coord })),
  ]
  const target = attacksResolved
    ? flags.find((flag) => !pieces.some((piece) => isSameCoord(piece.coord, flag)) && !(flag.q === 0 && flag.r === 0 && backups.length > 0))
    : undefined
  const targetIsCore = target?.q === 0 && target?.r === 0
  const board = makeTutorialBoard(pieces, target && !targetIsCore ? [target] : [])
  const attackCount = tutorialAttackerAttackCount(pieces)
  const attackEvents: AttackEvent[] = attacksResolved && flags.length > 0
    ? Array.from({ length: attackCount }, (_, index) => ({ side: 'Attacker', coord: flags[index % flags.length] }))
    : []

  const toggleFlag = (coord: Coord) => {
    if (attacksResolved) return
    setFlags((current) => current.some((flag) => isSameCoord(flag, coord))
      ? current.filter((flag) => !isSameCoord(flag, coord))
      : [...current, coord])
  }

  const toggleMarker = (coord: Coord) => {
    if (attacksResolved) return
    setMarkers((current) => current.some((marker) => isSameCoord(marker, coord))
      ? current.filter((marker) => !isSameCoord(marker, coord))
      : [...current, coord])
  }

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate('/tutorial/cracker/pieces', { state: { attackerCoord, backups } })}>← 駒の配置へ戻る</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>チュートリアルをスキップ ↗</button>
      </header>
      <section className="tutorial-content tutorial-piece-content" aria-labelledby="flagging-title">
        <p className="tutorial-eyebrow">CRACKER　/　TURN ACTION</p>
        <h1 id="flagging-title">配置を確定して攻撃先を選ぶ</h1>
        <p className="tutorial-lead">駒フェーズを確定するとフラッグフェーズへ進みます。攻撃したいマスを右クリックしてフラッグを置き、攻撃フェーズで攻撃を実行します。</p>
        <TutorialPhaseStrip current={attacksResolved ? 'Attack' : 'Flagging'} />

        <div className="tutorial-placement-layout tutorial-piece-layout">
          <div>
            <div className="tutorial-board-wrap">
              <HexBoard
                board={board}
                coreHits={targetIsCore ? 1 : 0}
                currentTurn={1}
                attackEvents={attackEvents}
                myFlags={flags}
                markers={markers}
                onTileLeftClick={(coord) => { if (markerMode) toggleMarker(coord) }}
                onTileRightClick={(coord) => toggleFlag(coord)}
              />
            </div>
            <div className="tutorial-piece-controls" aria-label="盤面操作">
              <button type="button" disabled={attacksResolved} aria-pressed={markerMode} onClick={() => setMarkerMode((current) => !current)}>
                {markerMode ? '● マーカーモード中' : '● マーカーを使う'}
              </button>
              <span>フラッグ：{flags.length}　/　マーカー：{markers.length}</span>
            </div>
            <div className="tutorial-board-instructions" aria-label="フラッグとマーカーの操作方法">
              {attacksResolved
                ? <p>フラッグを確定したため、フラッグとマーカーは変更できません。</p>
                : <>
                    <p><b>フラッグ：</b>マスを右クリック。もう一度右クリックすると外せます。</p>
                    <p><b>マーカー：</b>「マーカーを使う」を押してからマスを左クリック。同じマスをもう一度左クリックすると外せます。</p>
                  </>}
            </div>
          </div>
          <aside className="tutorial-placement-card tutorial-piece-card">
            <span className="tutorial-side-label">{attacksResolved ? 'ATTACK PHASE' : 'FLAGGING PHASE'}</span>
            <h2>{attacksResolved ? '攻撃が実行されました' : '攻撃先をフラッグで指定'}</h2>
            {!attacksResolved ? (
              <>
                <p>置いたフラッグのマスが攻撃候補になります。攻撃1回ごとに、その中から1マスがランダムに選ばれます。選ばれたマスは毎回抽選されるため、同じマスに何度も攻撃が向かうこともあります。攻撃回数よりフラッグが少なくても大丈夫です。</p>
                <p className="tutorial-marker-description"><b>マーカー</b>は自分だけに見える目印で、攻撃先の抽選には入りません。フラッグと違い、攻撃回数にも影響しません。</p>
                <p>自分の駒に攻撃が当たっても破壊されません。また、バックアップ駒が残る間は核サーバーへの攻撃は無効です。</p>
                <button className="tutorial-next-piece" type="button" disabled={flags.length === 0} onClick={() => setAttacksResolved(true)}>
                  フラッグを確定して攻撃へ <span aria-hidden="true">→</span>
                </button>
                {flags.length === 0 && <p className="tutorial-place-prompt">まず盤面のマスを右クリックしてフラッグを置いてください。</p>}
              </>
            ) : (
              <>
                {targetIsCore
                  ? <p>バックアップ駒がなくなった状態で核サーバーへの攻撃が命中しました。核サーバーへの命中を3回重ねると、クラッカー側の勝利です。</p>
                  : target
                    ? <p>この例では、攻撃が有効なフラッグ先に命中しました。相手駒があるマスなら駒が破壊され、そのマスは次のターン中だけ不動タイルになります。</p>
                  : <p>今回選んだフラッグ先には攻撃が有効になりませんでした。自分の駒への攻撃は何も起きず、バックアップ駒が残る間の核サーバー攻撃も無効です。</p>}
                <div className="tutorial-attack-value"><span>攻撃回数</span><b>{attackCount} 回</b></div>
                {target && !targetIsCore && <p className="tutorial-immobile-note"><b>不動タイル</b>：盤面の灰色のマスです。次のターンが終わるまで新しい駒を置けません。</p>}
                <button className="tutorial-next-piece" type="button" onClick={() => navigate('/tutorial/flow?side=cracker')}>
                  攻撃結果を確認して終了 <span aria-hidden="true">→</span>
                </button>
              </>
            )}
          </aside>
        </div>
        <footer className="tutorial-footer">
          <span>{attacksResolved ? '4. 攻撃フェーズ' : '3. フラッグフェーズ'}</span>
          <span>駒フェーズの確定後に進行</span>
        </footer>
      </section>
    </main>
  )
}
