import { useNavigate } from 'react-router-dom'
import './TutorialPage.css'

export default function TutorialSideSelectPage() {
  const navigate = useNavigate()

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate('/')}>← タイトルへ</button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>チュートリアルをスキップ ↗</button>
      </header>
      <section className="tutorial-content tutorial-select-content" aria-labelledby="tutorial-select-title">
        <p className="tutorial-eyebrow">TUTORIAL　/　START</p>
        <h1 id="tutorial-select-title">どちらの陣営で練習しますか？</h1>
        <p className="tutorial-lead">ゲーム概要とゲーム全体の流れを確認したあと、選んだ陣営の操作を体験できます。</p>
        <div className="tutorial-select-cards">
          <button className="tutorial-select-card tutorial-select-cracker" type="button" onClick={() => navigate('/tutorial/overview?side=cracker')}>
            <span className="tutorial-side-label">CRACKER</span>
            <strong>クラッカー側</strong>
            <span>分散駒を配置し、探知を使って攻撃の足がかりを作る</span>
            <i aria-hidden="true">→</i>
          </button>
          <button className="tutorial-select-card tutorial-select-company" type="button" onClick={() => navigate('/tutorial/overview?side=company')}>
            <span className="tutorial-side-label">COMPANY</span>
            <strong>カンパニー側</strong>
            <span>バックアップ駒を配置し、探知を使って会社を守る</span>
            <i aria-hidden="true">→</i>
          </button>
        </div>
        <p className="tutorial-select-shared">ゲーム概要・ゲームの流れ・両陣営の勝利条件は、どちらを選んでも共通で確認できます。</p>
      </section>
    </main>
  )
}
