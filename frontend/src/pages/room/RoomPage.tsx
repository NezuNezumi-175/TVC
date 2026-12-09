
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import './RoomPage.css'

export default function RoomPage() {
  const { roomId } = useParams()
  const navigate = useNavigate()

  // 仮設定：現在はホストとして表示
  const isHost = true

  const [myReady, setMyReady] = useState(false)

  // サーバー接続後に実際の情報へ置き換える
  const opponentJoined = false
  const opponentReady = false

  const bothReady = myReady && opponentReady

  const handleStart = () => {
    if (!isHost || !bothReady) return

    // TODO: Rustサーバーへゲーム開始要求を送信する
    alert('ゲーム開始処理はサーバー接続後に実装します。')
  }

  return (
    <main className="app">
      <header className="header">
        <div className="logo">C<span>×</span>C</div>
        <div className="header-label">ONLINE CARD BATTLE</div>
      </header>

      <section className="room-screen">
        <div className="room-heading">
          <p className="eyebrow">WAITING ROOM</p>
          <h1>ROOM</h1>
          <p>対戦相手と合流して、ゲーム開始を待ちましょう。</p>
        </div>

        <div className="room-id-panel">
          <span>ROOM ID</span>
          <strong>{roomId}</strong>
        </div>

        <div className="player-slots">
          <div className="player-slot">
            <span className="player-role">
              {isHost ? 'HOST' : 'GUEST'}
            </span>

            <div className="player-icon">
              {isHost ? 'H' : 'G'}
            </div>

            <h2>あなた</h2>

            <span className={`player-status ${myReady ? 'ready' : ''}`}>
              {myReady ? '準備完了' : '準備中'}
            </span>
          </div>

          <div className="versus">VS</div>

          <div className="player-slot">
            <span className="player-role">
              {isHost ? 'GUEST' : 'HOST'}
            </span>

            <div className="player-icon guest">
              {opponentJoined ? 'G' : '?'}
            </div>

            <h2>{opponentJoined ? '対戦相手' : '参加者待ち'}</h2>

            <span className={`player-status ${opponentReady ? 'ready' : ''}`}>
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
            onClick={() => setMyReady(!myReady)}
          >
            {myReady ? '準備を取り消す' : '準備完了'}
          </button>

          {isHost && (
            <button
              className="start-game-button"
              disabled={!bothReady}
              onClick={handleStart}
            >
              GAME START
            </button>
          )}

          <p className="room-message">
            {!opponentJoined
              ? '対戦相手の参加を待っています。'
              : bothReady
                ? '全員の準備が完了しました。ホストはゲームを開始できます。'
                : '両プレイヤーの準備完了を待っています。'}
          </p>
        </div>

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
