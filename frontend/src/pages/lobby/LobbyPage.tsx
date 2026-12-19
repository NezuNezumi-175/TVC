
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { createRoom, joinRoom } from '../../services/api'
import footmanImage from '../../assets/footman.webp'
import businessmanImage from '../../assets/businessman.webp'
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
    <main className="app desk-app">
      <div className="lobby-background" aria-hidden="true" />

      {/* ヘッダー */}
      <header className="header desk-header">
        <div className="logo lobby-logo" aria-label="TVC">
          <span className="logo-red">T</span><span className="logo-gray">V</span><span className="logo-blue">C</span>
        </div>

        <div className="header-label lobby-header-label">CRACKER VS COMPANY</div>
        <div className="desk-status">
          ONLINE BATTLE SYSTEM
        </div>
      </header>

      {/* デスク上のロビー */}
      <section
        className="lobby-screen desk-screen"
        aria-labelledby="lobby-title"
      >
        <div className="lobby-characters" aria-hidden="true">
          <img className="lobby-character lobby-character-left" src={footmanImage} alt="" />
          <img className="lobby-character lobby-character-right" src={businessmanImage} alt="" />
        </div>

        {/* タイトル */}
        <div className="desk-heading">
          <div className="desk-date">
            <span className="desk-dot" />
            BATTLE DEPARTMENT / ENTRY DESK
          </div>

          <p className="lobby-eyebrow">
            対戦準備室
          </p>

          <h1 id="lobby-title">
            対戦を開始する
          </h1>

          <p className="desk-description">
            対戦方法を選択してください。
            下記のマニュアルに従って手続きを進めます。
          </p>
        </div>

        {/* マニュアル2冊 */}
        <div className="manual-container">

          {/* マニュアル01：部屋作成 */}
          <article className="manual-paper create-manual">

            <div className="paper-clip">
              <span />
            </div>

            <div className="paper-top">
              <span>INSTRUCTION MANUAL</span>
              <span>NO. 001</span>
            </div>

            <div className="paper-stamp">
              CREATE
            </div>

            <div className="manual-number">
              01
            </div>

            <div className="manual-content">
              <p className="manual-category">
                ROOM CREATION GUIDE
              </p>

              <h2>
                対戦ルームを<br />
                作成する
              </h2>

              <div className="manual-divider" />

              <p className="manual-description">
                新しい対戦ルームを作成します。
                作成後に発行される部屋番号を
                対戦相手に共有してください。
              </p>

              <div className="manual-steps">
                <div className="manual-step">
                  <span>01</span>
                  <p>作成ボタンを押す</p>
                </div>

                <div className="manual-step">
                  <span>02</span>
                  <p>部屋番号を確認する</p>
                </div>

                <div className="manual-step">
                  <span>03</span>
                  <p>相手に番号を共有する</p>
                </div>
              </div>

              <button
                className="manual-button create-button"
                onClick={handleCreateRoom}
                disabled={loading}
              >
                <span>
                  {loading
                    ? 'CREATING ROOM...'
                    : '部屋を作成する'}
                </span>
                <span className="button-arrow">→</span>
              </button>
            </div>

            <div className="paper-footer">
              <span>CRACKER VS COMPANY</span>
              <span>PAGE 01 / 02</span>
            </div>
          </article>

          {/* マニュアル02：部屋参加 */}
          <article className="manual-paper join-manual">

            <div className="paper-clip">
              <span />
            </div>

            <div className="paper-top">
              <span>INSTRUCTION MANUAL</span>
              <span>NO. 002</span>
            </div>

            <div className="paper-stamp join-stamp">
              JOIN
            </div>

            <div className="manual-number">
              02
            </div>

            <div className="manual-content">
              <p className="manual-category">
                ROOM ENTRY GUIDE
              </p>

              <h2>
                対戦ルームに<br />
                参加する
              </h2>

              <div className="manual-divider" />

              <p className="manual-description">
                すでに作成されている対戦ルームに
                参加します。相手から共有された
                部屋番号を入力してください。
              </p>

              <div className="manual-steps">
                <div className="manual-step">
                  <span>01</span>
                  <p>相手から番号を受け取る</p>
                </div>

                <div className="manual-step">
                  <span>02</span>
                  <p>部屋番号を入力する</p>
                </div>

                <div className="manual-step">
                  <span>03</span>
                  <p>参加ボタンを押す</p>
                </div>
              </div>

              <form onSubmit={handleJoinRoom}>

                <label htmlFor="room-code">
                  ROOM ACCESS CODE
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
                  disabled={loading}
                />

                <button
                  className="manual-button join-button"
                  type="submit"
                  disabled={loading}
                >
                  <span>
                    {loading
                      ? 'JOINING ROOM...'
                      : '部屋に参加する'}
                  </span>
                  <span className="button-arrow">→</span>
                </button>
              </form>
            </div>

            <div className="paper-footer">
              <span>CRACKER VS COMPANY</span>
              <span>PAGE 02 / 02</span>
            </div>
          </article>

        </div>

        {/* エラー */}
        {error && (
          <p role="alert" className="api-error">
            {error}
          </p>
        )}

        {/* 戻る */}
        <button
          className="desk-back-button"
          onClick={() => navigate('/')}
          disabled={loading}
        >
          ← タイトル画面へ戻る
        </button>

      </section>

      {/* フッター */}
      <footer className="footer desk-footer">
        <span>CRACKER VS COMPANY</span>
        <span>INTERNAL BATTLE DOCUMENT / 2026</span>
      </footer>

    </main>
  )
}
