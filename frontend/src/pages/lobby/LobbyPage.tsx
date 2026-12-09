
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { createRoom, joinRoom } from '../../services/api'
import './LobbyPage.css'

export default function LobbyPage() {
  const navigate = useNavigate()

  const [roomCode, setRoomCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // 部屋作成
  const handleCreateRoom = async () => {
    try {
      setLoading(true)
      setError('')

      const data = await createRoom()

      sessionStorage.setItem(
        `cvc:${data.room_id}:token`,
        data.player_token
      )

      sessionStorage.setItem(
        `cvc:${data.room_id}:role`,
        data.role
      )

      navigate(`/room/${data.room_id}`)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : '部屋の作成に失敗しました'
      )
    } finally {
      setLoading(false)
    }
  }

  // 部屋参加
  const handleJoinRoom = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    const id = roomCode.trim().toUpperCase()

    if (!id) return

    try {
      setLoading(true)
      setError('')

      const data = await joinRoom(id)

      sessionStorage.setItem(
        `cvc:${data.room_id}:token`,
        data.player_token
      )

      sessionStorage.setItem(
        `cvc:${data.room_id}:role`,
        data.role
      )

      navigate(`/room/${data.room_id}`)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : '部屋への参加に失敗しました'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="app">
      <header className="header">
        <div className="logo">C<span>×</span>C</div>
        <div className="header-label">
          ONLINE CARD BATTLE
        </div>
      </header>

      <section
        className="lobby-screen"
        aria-labelledby="lobby-title"
      >
        <div className="lobby-heading">
          <p className="lobby-eyebrow">
            MULTIPLAYER LOBBY
          </p>

          <h1 id="lobby-title">ROOM</h1>

          <p>
            対戦部屋を作成するか、既存の部屋に参加してください。
          </p>
        </div>

        <div className="lobby-options">
          <article className="lobby-card">
            <div className="lobby-card-number">
              01 / CREATE
            </div>

            <h2>部屋を作成</h2>

            <p>新しい対戦部屋を作成します。</p>

            <button
              className="lobby-button"
              onClick={handleCreateRoom}
              disabled={loading}
            >
              {loading ? 'PLEASE WAIT...' : 'CREATE ROOM'}
              <span aria-hidden="true"> →</span>
            </button>
          </article>

          <form
            className="lobby-card"
            onSubmit={handleJoinRoom}
          >
            <div className="lobby-card-number">
              02 / JOIN
            </div>

            <h2>部屋に参加</h2>

            <p>部屋番号を入力してください。</p>

            <label htmlFor="room-code">
              ROOM CODE
            </label>

            <input
              id="room-code"
              value={roomCode}
              onChange={(event) =>
                setRoomCode(event.target.value)
              }
              placeholder="部屋番号を入力"
              autoComplete="off"
              maxLength={6}
              required
            />

            <button
              className="lobby-button"
              type="submit"
              disabled={loading}
            >
              {loading ? 'PLEASE WAIT...' : 'JOIN ROOM'}
              <span aria-hidden="true"> →</span>
            </button>
          </form>
        </div>

        {error && (
          <p role="alert" className="api-error">
            {error}
          </p>
        )}

        <button
          className="lobby-back-button"
          onClick={() => navigate('/')}
          disabled={loading}
        >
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
