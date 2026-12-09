
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  getRoom,
  setReady,
  startGame,
  type RoomView,
} from '../../services/api'

import './RoomPage.css'

export default function RoomPage() {
  const { roomId } = useParams()
  const navigate = useNavigate()

  const [room, setRoom] = useState<RoomView | null>(null)
  const [playerToken, setPlayerToken] = useState('')
  const [role, setRole] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // プレイヤー情報を取得
  useEffect(() => {
    if (!roomId) return

    const token = sessionStorage.getItem(
      `cvc:${roomId}:token`
    )

    const savedRole = sessionStorage.getItem(
      `cvc:${roomId}:role`
    )

    if (!token || !savedRole) {
      setError('プレイヤー情報が見つかりません。')
      return
    }

    setPlayerToken(token)
    setRole(savedRole)
  }, [roomId])

  // 部屋情報を定期取得
  useEffect(() => {
    if (!roomId || !playerToken) return

    let active = true

    const fetchRoom = async () => {
      try {
        const data = await getRoom(roomId)

        if (active) {
          setRoom(data)
          setError('')
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : '部屋情報の取得に失敗しました'
          )
        }
      }
    }

    fetchRoom()

    const interval = window.setInterval(
      fetchRoom,
      2000
    )

    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [roomId, playerToken])

  // 自分の準備状態
  const myReady = role === 'host'
    ? room?.host_ready ?? false
    : room?.guest_ready ?? false

  // 相手の参加・準備状態
  const opponentJoined = role === 'host'
    ? room?.guest_joined ?? false
    : true

  const opponentReady = role === 'host'
    ? room?.guest_ready ?? false
    : room?.host_ready ?? false

  const bothReady =
    room !== null &&
    room.guest_joined &&
    room.host_ready &&
    room.guest_ready

  // 準備状態変更
  const handleReady = async () => {
    if (!roomId || !playerToken || !room) return

    try {
      setLoading(true)
      setError('')

      const updatedRoom = await setReady(
        roomId,
        playerToken,
        !myReady
      )

      setRoom(updatedRoom)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : '準備状態の変更に失敗しました'
      )
    } finally {
      setLoading(false)
    }
  }

  // ゲーム開始
  const handleStart = async () => {
    if (
      !roomId ||
      !playerToken ||
      role !== 'host' ||
      !bothReady
    ) {
      return
    }

    try {
      setLoading(true)
      setError('')

      const updatedRoom = await startGame(
        roomId,
        playerToken
      )

      setRoom(updatedRoom)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'ゲーム開始に失敗しました'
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

      <section className="room-screen">
        <div className="room-heading">
          <p className="eyebrow">WAITING ROOM</p>
          <h1>ROOM</h1>
          <p>
            対戦相手と合流して、ゲーム開始を待ちましょう。
          </p>
        </div>

        <div className="room-id-panel">
          <span>ROOM ID</span>
          <strong>{roomId}</strong>
        </div>

        {room && (
          <>
            <div className="player-slots">
              <div className="player-slot">
                <span className="player-role">
                  {role === 'host' ? 'HOST' : 'GUEST'}
                </span>

                <div className="player-icon">
                  {role === 'host' ? 'H' : 'G'}
                </div>

                <h2>あなた</h2>

                <span
                  className={`player-status ${
                    myReady ? 'ready' : ''
                  }`}
                >
                  {myReady ? '準備完了' : '準備中'}
                </span>
              </div>

              <div className="versus">VS</div>

              <div className="player-slot">
                <span className="player-role">
                  {role === 'host' ? 'GUEST' : 'HOST'}
                </span>

                <div className="player-icon guest">
                  {opponentJoined
                    ? role === 'host' ? 'G' : 'H'
                    : '?'}
                </div>

                <h2>
                  {opponentJoined
                    ? '対戦相手'
                    : '参加者待ち'}
                </h2>

                <span
                  className={`player-status ${
                    opponentReady ? 'ready' : ''
                  }`}
                >
                  {!opponentJoined
                    ? '未参加'
                    : opponentReady
                      ? '準備完了'
                      : '準備中'}
                </span>
              </div>
            </div>

            <div className="room-actions">
              <button
                className="room-button"
                onClick={handleReady}
                disabled={loading || room.started}
              >
                {myReady
                  ? '準備を取り消す'
                  : '準備完了'}
              </button>

              {role === 'host' && (
                <button
                  className="start-game-button"
                  disabled={
                    loading ||
                    !bothReady ||
                    room.started
                  }
                  onClick={handleStart}
                >
                  {room.started
                    ? 'GAME STARTED'
                    : 'GAME START'}
                </button>
              )}

              <p className="room-message">
                {room.started
                  ? 'ゲームが開始されました。'
                  : !opponentJoined
                    ? '対戦相手の参加を待っています。'
                    : bothReady
                      ? '全員の準備が完了しました。ホストはゲームを開始できます。'
                      : '両プレイヤーの準備完了を待っています。'}
              </p>
            </div>
          </>
        )}

        {!room && !error && (
          <p className="room-message">
            部屋情報を取得しています...
          </p>
        )}

        {error && (
          <p role="alert" className="api-error">
            {error}
          </p>
        )}

        <button
          className="back-button"
          onClick={() => navigate('/lobby')}
        >
          ← 部屋一覧へ戻る
        </button>
      </section>

      <footer className="footer">
        <span>CRACKER VS COMPANY</span>
        <span>WEB EDITION / DEVELOPMENT BUILD</span>
      </footer>
    </main>
  )
}
