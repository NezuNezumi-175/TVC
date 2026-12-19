import { useNavigate, useSearchParams } from 'react-router-dom'
import './TutorialPage.css'

const steps = [
  { number: '01', title: '初期配置', detail: 'クラッカー側が分散駒を置き、カンパニー側が内側にバックアップ駒を3個配置', active: true },
  { number: '02', title: '探知フェーズ', detail: '各ターン最大3回、周囲の駒数を調べる。相手の駒の種類や正確な位置はわからない' },
  { number: '03', title: '駒フェーズ', detail: '各陣営が最大3個まで駒を仮配置します。相手の今回の仮配置は見えず、両者が確定すると共有盤面に反映されます。同じマスを選ぶと両方無効になり、そのマスは不動タイルになります' },
  { number: '04', title: 'フラッグフェーズ', detail: '配置確定後、攻撃先にしたいマスを選ぶ。マーカーは目印として使える' },
  { number: '05', title: '攻撃フェーズ', detail: '攻撃回数に応じた攻撃がアニメーションで表示され、命中結果が盤面に反映される' },
  { number: '06', title: '次のターンへ', detail: '探知回数や配置数が戻り、同じ4フェーズを繰り返す。3回の核攻撃成功か15ターンで勝敗が決まる' },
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
        <p className="tutorial-lead">最初の配置のあと、探知・駒配置・フラッグ・攻撃の順でターンが進みます。まず全体の順番を見てから、選んだ陣営の操作を体験します。</p>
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
