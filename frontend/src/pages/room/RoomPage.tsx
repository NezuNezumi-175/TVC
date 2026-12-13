
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  connectRoomSocket,
  setReady,
  startGame,
  setRematchReady,
  leaveRoom,
  getGame,
  type RoomView,
  type GameView,
} from '../../services/api'
import GameBoard from '../../features/game-board/GameBoard'

import './RoomPage.css'

export default function RoomPage() {
  const { roomId } = useParams()
  const navigate = useNavigate()

  const [room, setRoom] = useState<RoomView | null>(null)
  const [game, setGame] = useState<GameView | null>(null)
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

  
  // ==========================================
  // WebSocketによるリアルタイム同期
  // ==========================================

  useEffect(() => {
    if (!roomId || !playerToken) return

    let active = true

    const socket = connectRoomSocket(
      roomId,
      playerToken,

      // 部屋情報を受信したとき
      (data) => {
        if (!active) return

        setRoom(data)
        setError('')
        if (data.started) {
          void getGame(roomId, playerToken)
            .then((updatedGame) => {
              if (active) setGame(updatedGame)
            })
            .catch((reason: unknown) => {
              if (active) {
                setError(
                  reason instanceof Error
                    ? reason.message
                    : 'ゲーム情報を取得できませんでした'
                )
              }
            })
        }
      },

      // 通信エラー
      (message) => {
        if (!active) return

        setError(message)
      }
    )

    return () => {
      active = false
      socket.close()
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

  const handleRematch = async () => {
    if (!roomId || !playerToken || !room) return
    try {
      setLoading(true)
      setError('')
      setRoom(await setRematchReady(roomId, playerToken, !myRematchReady))
    } catch (err) {
      setError(err instanceof Error ? err.message : '再戦の選択に失敗しました')
    } finally {
      setLoading(false)
    }
  }

  const handleLeaveRoom = async () => {
    if (!roomId || !playerToken || loading) return
    try {
      setLoading(true)
      setError('')
      await leaveRoom(roomId, playerToken)
      sessionStorage.removeItem(`cvc:${roomId}:token`)
      sessionStorage.removeItem(`cvc:${roomId}:role`)
      navigate('/lobby')
    } catch (err) {
      setError(err instanceof Error ? err.message : '部屋の退出に失敗しました')
    } finally {
      setLoading(false)
    }
  }

  const myRematchReady = role === 'host'
    ? room?.host_rematch_ready ?? false
    : room?.guest_rematch_ready ?? false
  const opponentRematchReady = role === 'host'
    ? room?.guest_rematch_ready ?? false
    : room?.host_rematch_ready ?? false

  if (room?.started && room.game && playerToken && (role === 'host' || role === 'guest')) {
    if (room.game.winner) {
      const myRole = role === 'host' ? 'attacker' : 'defender'
      return (
        <main className="app result-screen">
          <header className="header">
            <div className="logo">C<span>×</span>C</div>
            <div className="header-label">ONLINE CARD BATTLE</div>
          </header>
          <section className="result-panel" aria-labelledby="result-title">
            <p className="eyebrow">ROOM {room.room_id} · GAME RESULT</p>
            <h1 id="result-title">{room.game.winner === myRole ? 'VICTORY' : 'DEFEAT'}</h1>
            <p className="result-message">
              {room.game.winner === myRole ? 'あなたの勝利です！' : 'あなたの敗北です。'}
            </p>
            <div className="result-stats">
              <span>最終ラウンド <strong>{room.game.round}</strong></span>
              <span>核拠点耐久 <strong>{room.game.core_health}</strong></span>
              <span>攻撃側耐久 <strong>{room.game.attacker_health}</strong></span>
            </div>
            <button className="start-game-button" disabled={loading} onClick={() => void handleRematch()}>
              {myRematchReady ? '再戦の選択を取り消す' : 'もう一度対戦する'}
            </button>
            <p className="room-message" aria-live="polite">
              {myRematchReady
                ? opponentRematchReady ? '新しいゲームを準備しています…' : '相手の再戦選択を待っています。'
                : opponentRematchReady ? '相手は再戦を希望しています。'
                  : '再戦するか、ロビーへ戻るか選んでください。'}
            </p>
            <button className="back-button" disabled={loading} onClick={() => void handleLeaveRoom()}>
              {loading ? '退出中...' : 'ロビーへ戻る'}
            </button>
            {error && <p role="alert" className="api-error">{error}</p>}
          </section>
          <footer className="footer">
            <span>CRACKER VS COMPANY</span>
            <span>WEB EDITION / DEVELOPMENT BUILD</span>
          </footer>
        </main>
      )
    }

    return (
      <GameBoard
        roomId={room.room_id}
        playerToken={playerToken}
        playerRole={role === 'host' ? 'attacker' : 'defender'}
        publicGame={room.game}
        game={game}
        onGameUpdate={setGame}
      />
    )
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
          disabled={loading || !playerToken}
          onClick={() => void handleLeaveRoom()}
        >
          {loading ? '退出中...' : '← ロビーへ戻る'}
        </button>
      </section>

      <footer className="footer">
        <span>CRACKER VS COMPANY</span>
        <span>WEB EDITION / DEVELOPMENT BUILD</span>
      </footer>
    </main>
  )
}
