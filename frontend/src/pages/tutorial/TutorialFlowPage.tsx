import { useNavigate, useSearchParams } from 'react-router-dom'
import './TutorialPage.css'

const steps = [
  { number: '01', title: '初期配置', detail: 'クラッカー側が分散駒を置き、カンパニー側が内側にバックアップ駒を3個配置', active: true },
  { number: '02', title: '初期探知', detail: '盤面の周囲を探知して、相手の気配を調べる' },
  { number: '03', title: '駒を配置', detail: '両陣営がそれぞれ駒を置き、攻撃網や防衛網を広げる' },
  { number: '04', title: '行動を確定', detail: '両者の行動が確定すると、盤面に反映される' },
  { number: '05', title: '攻撃と防御', detail: '攻撃回数や防御効果を解決し、次のターンへ進む' },
  { number: '06', title: '勝敗が決まる', detail: '核サーバーへの攻撃成功、または15ターン経過で終了' },
]

export default function TutorialFlowPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const side = searchParams.get('side') === 'company' ? 'company' : 'cracker'
  const nextPath = side === 'company' ? '/tutorial/company/placement' : '/tutorial/cracker/placement'

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate(`/tutorial/overview?side=${side}`)}>← ゲーム概要</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>スキップして対戦へ ↗</button>
      </header>
      <section className="tutorial-content tutorial-flow-content" aria-labelledby="flow-title">
        <p className="tutorial-eyebrow">TUTORIAL　/　02　·　ROADMAP</p>
        <h1 id="flow-title">ゲームの流れ</h1>
        <p className="tutorial-lead">まずは全体の順番を見てから、最初の操作を実際にやってみましょう。</p>
        <ol className="tutorial-flow-list">
          {steps.map((step, index) => (
            <li className={`tutorial-flow-step${step.active ? ' is-active' : ''}`} key={step.number}>
              <span className="tutorial-flow-number">{step.number}</span>
              <div><h2>{step.title}</h2><p>{step.detail}</p></div>
              {index < steps.length - 1 && <span className="tutorial-flow-arrow" aria-hidden="true">↓</span>}
            </li>
          ))}
        </ol>
        <footer className="tutorial-footer">
          <span>02　ゲームの流れ</span>
          <button type="button" onClick={() => navigate(nextPath)}>
            {side === 'company' ? 'カンパニー側の初期配置へ' : 'クラッカー側の初期配置へ'} <span aria-hidden="true">→</span>
          </button>
        </footer>
      </section>
    </main>
  )
}
