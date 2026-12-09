import { useNavigate } from 'react-router-dom'
import './TitlePage.css'

export default function TitlePage() {
  const navigate = useNavigate()

  return (
    <main className="app title-page">
      <header className="header">
        <div className="logo">C<span>×</span>C</div>
        <div className="header-label">ONLINE CARD BATTLE</div>
      </header>

      <section className="title-hero" aria-labelledby="game-title">
        <p className="title-eyebrow">ONLINE CARD BATTLE</p>
        <h1 id="game-title">
          CRACKER <span>VS</span> COMPANY
        </h1>
        <p className="title-description">戦略を組み立て、勝利をつかめ。</p>
        <button className="start-button" onClick={() => navigate('/lobby')}>
          START GAME <span aria-hidden="true">→</span>
        </button>
      </section>

      <footer className="footer">
        <span>CRACKER VS COMPANY</span>
        <span>WEB EDITION / DEVELOPMENT BUILD</span>
      </footer>
    </main>
  )
}
