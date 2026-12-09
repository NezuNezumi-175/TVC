import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import './LobbyPage.css'

export default function LobbyPage() {
  const navigate = useNavigate()
  const [roomCode, setRoomCode] = useState('')

  const createRoom = () => {
    const id = Math.random().toString(36).substring(2, 8).toUpperCase()
    navigate(`/room/${id}`)
  }

  const joinRoom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const id = roomCode.trim().toUpperCase()

    if (id) {
      navigate(`/room/${id}`)
    }
  }

  return (
    <main className="app">
      <header className="header">
        <div className="logo">C<span>×</span>C</div>
        <div className="header-label">ONLINE CARD BATTLE</div>
      </header>

      <section className="lobby-screen" aria-labelledby="lobby-title">
        <div className="lobby-heading">
          <p className="lobby-eyebrow">MULTIPLAYER LOBBY</p>
          <h1 id="lobby-title">ROOM</h1>
          <p>対戦部屋を作成するか、既存の部屋に参加してください。</p>
        </div>

        <div className="lobby-options">
          <article className="lobby-card">
            <div className="lobby-card-number">01 / CREATE</div>
            <h2>部屋を作成</h2>
            <p>新しい対戦部屋を作成します。</p>
            <button className="lobby-button" onClick={createRoom}>
              CREATE ROOM <span aria-hidden="true">→</span>
            </button>
          </article>

          <form className="lobby-card" onSubmit={joinRoom}>
            <div className="lobby-card-number">02 / JOIN</div>
            <h2>部屋に参加</h2>
            <p>部屋番号を入力してください。</p>
            <label htmlFor="room-code">ROOM CODE</label>
            <input
              id="room-code"
              value={roomCode}
              onChange={(event) => setRoomCode(event.target.value)}
              placeholder="部屋番号を入力"
              autoComplete="off"
              required
            />
            <button className="lobby-button" type="submit">
              JOIN ROOM <span aria-hidden="true">→</span>
            </button>
          </form>
        </div>

        <button className="lobby-back-button" onClick={() => navigate('/')}>
          ← BACK TO TITLE
        </button>
      </section>

      <footer className="footer">
        <span>CRACKER VS COMPANY</span>
        <span>WEB EDITION / DEVELOPMENT BUILD</span>
      </footer>
    </main>
  )
}
