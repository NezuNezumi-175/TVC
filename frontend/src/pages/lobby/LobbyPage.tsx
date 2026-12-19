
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
          <div className="header-label">オンライン対戦</div>
      </header>

      <section
        className="lobby-screen"
        aria-labelledby="lobby-title"
      >
        <div className="lobby-heading">
          <p className="lobby-eyebrow">
            対戦ロビー
          </p>

          <h1 id="lobby-title">対戦する</h1>

          <p>
            新しい部屋を作るか、部屋番号を入力して参加できます。
          </p>
        </div>

        <div className="lobby-options">
          <article className="lobby-card">
            <div className="lobby-card-number">
              01　部屋を作る
            </div>

            <h2>部屋を作成</h2>

            <p>部屋を作ったら、相手に部屋番号を伝えましょう。</p>

            <button
              className="lobby-button"
              onClick={handleCreateRoom}
              disabled={loading}
            >
              {loading ? '部屋を作成しています…' : '部屋を作る'}
              <span aria-hidden="true"> →</span>
            </button>
          </article>

          <form
            className="lobby-card"
            onSubmit={handleJoinRoom}
          >
            <div className="lobby-card-number">
              02　部屋に参加
            </div>

            <h2>部屋に参加</h2>

            <p>相手から教えてもらった部屋番号を入力してください。</p>

            <label htmlFor="room-code">
              部屋番号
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
              {loading ? '参加しています…' : '部屋に参加する'}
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
          ← タイトルへ戻る
        </button>
      </section>

      <footer className="footer">
        <span>CRACKER VS COMPANY</span>
        <span>ブラウザ版</span>
      </footer>
    </main>
  )
}
