import { useNavigate } from 'react-router-dom'
import './TutorialPage.css'

export default function TutorialPage() {
  const navigate = useNavigate()

  return (
    <main className="tutorial-page">
      <header className="tutorial-header">
        <button className="tutorial-back" type="button" onClick={() => navigate('/')}>
          ← タイトルへ
        </button>
        <div className="tutorial-mark" aria-label="TVC">T<span>V</span>C</div>
        <button className="tutorial-skip" type="button" onClick={() => navigate('/lobby')}>スキップして対戦へ ↗</button>
      </header>
      <section className="tutorial-content" aria-labelledby="tutorial-title">
        <p className="tutorial-eyebrow">GAME OVERVIEW</p>
        <h1 id="tutorial-title">ゲーム概要</h1>
        <p className="tutorial-lead">
          攻撃側と防衛側に分かれ、駒を置いて相手の狙いを読み合う、サイバーセキュリティをテーマにした対戦ゲームです。
        </p>
        <div className="tutorial-sides">
          <article className="tutorial-side tutorial-side-attack">
            <span className="tutorial-side-label">ATTACKER</span>
            <h2>攻撃側</h2>
            <p>駒を広げて防衛網を突破し、核サーバーへの攻撃を成功させます。</p>
            <p className="tutorial-goal"><b>勝利条件</b> 核サーバーに3回攻撃する</p>
          </article>
          <article className="tutorial-side tutorial-side-defend">
            <span className="tutorial-side-label">COMPANY</span>
            <h2>防衛側</h2>
            <p>バックアップや防御の駒を配置し、攻撃を防ぎながら時間を稼ぎます。</p>
            <p className="tutorial-goal"><b>勝利条件</b> 15ターンを守り切る</p>
          </article>
        </div>
        <aside className="tutorial-note">
          <span aria-hidden="true">◇</span>
          <p>同じ盤面を見ていても、相手の駒はすべて見えるわけではありません。限られた探知情報から相手の行動を予測することが重要です。</p>
        </aside>
        <footer className="tutorial-footer">
          <span>01　ゲーム概要</span>
          <button type="button" onClick={() => navigate('/tutorial/flow')}>
            次へ：ゲームの流れ <span aria-hidden="true">→</span>
          </button>
        </footer>
      </section>
    </main>
  )
}
