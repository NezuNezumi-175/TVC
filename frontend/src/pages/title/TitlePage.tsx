import { useNavigate } from 'react-router-dom'
import footmanImage from '../../assets/footman.webp'
import businessmanImage from '../../assets/businessman.webp'
import './TitlePage.css'

export default function TitlePage() {
  const navigate = useNavigate()

  return (
    <main className="title-page">
      <div className="title-background" />
      <h1 className="game-logo">
        <span className="logo-red">T</span>
        <span className="logo-gray">V</span>
        <span className="logo-blue">C</span>
      </h1>
      <section className="title-characters">
        <div className="title-character title-character-left"><img src={footmanImage} alt="Footman" /></div>
        <div className="title-character title-character-right"><img src={businessmanImage} alt="Businessman" /></div>
      </section>
      <nav className="title-actions" aria-label="メニュー">
        <button className="start-button" onClick={() => navigate('/summary')}>はじめる</button>
        <button className="tutorial-button" onClick={() => navigate('/tutorial')}>チュートリアル</button>
        <button className="tutorial-button" onClick={() => navigate('/security-guide')}>セキュリティ解説</button>
      </nav>
    </main>
  )
}
