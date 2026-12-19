import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { clearPlayerSession, leaveHexRoom } from '../../services/hexGameApi'
import footmanImage from '../../assets/footman.webp'
import businessmanImage from '../../assets/businessman.webp'
import '../lobby/LobbyPage.css'
import './ResultPage.css'

type ResultState = {
  winner?: 'Attacker' | 'Defender'
  roomId?: string
  playerToken?: string
  turn?: number
  coreHits?: number
  mySide?: 'Attacker' | 'Defender'
}

export default function ResultPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const result = (location.state ?? {}) as ResultState
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const won = result.winner !== undefined && result.winner === result.mySide

  const returnToLobby = async () => {
    if (loading) return
    setLoading(true)
    setError('')
    try {
      if (result.roomId && result.playerToken) {
        await leaveHexRoom(result.roomId, result.playerToken)
      }
      if (result.roomId) clearPlayerSession(result.roomId)
      navigate('/lobby', { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '部屋の退出に失敗しました')
      setLoading(false)
    }
  }

  return (
    <main className="app desk-app result-app">
      <div className="lobby-background" aria-hidden="true" />
      <header className="header desk-header">
        <div className="logo lobby-logo" aria-label="TVC">
          <span className="logo-red">T</span><span className="logo-gray">V</span><span className="logo-blue">C</span>
        </div>
        <div className="header-label lobby-header-label">CRACKER VS COMPANY</div>
        <div className="desk-status">BATTLE REPORT / CLOSED</div>
      </header>

      <section className="lobby-screen desk-screen result-screen" aria-labelledby="result-title">
        <div className="lobby-characters" aria-hidden="true">
          <img className="lobby-character lobby-character-left" src={footmanImage} alt="" />
          <img className="lobby-character lobby-character-right" src={businessmanImage} alt="" />
        </div>

        <div className="desk-heading">
          <div className="desk-date"><span className="desk-dot" />BATTLE DEPARTMENT / FINAL REPORT</div>
          <p className="lobby-eyebrow">対戦記録</p>
          <h1 id="result-title">{result.winner ? (won ? '作戦成功' : '作戦終了') : 'リザルト'}</h1>
          <p className="desk-description">
            {result.winner === 'Defender'
              ? '防衛作戦が終了しました。対戦結果を確認してください。'
              : result.winner === 'Attacker'
                ? '攻撃作戦が終了しました。対戦結果を確認してください。'
                : '今回の対戦結果を表示しています。'}
          </p>
        </div>

        <article className="manual-paper result-paper">
          <div className="paper-top"><span>INCIDENT RESPONSE REPORT</span><span>FINAL</span></div>
          <div className={`paper-stamp ${won ? 'result-stamp-win' : 'join-stamp'}`}>{won ? 'SUCCESS' : 'CLOSED'}</div>
          <div className="manual-number">03</div>
          <div className="manual-content result-content">
            <p className="manual-category">SECURITY OPERATION / SUMMARY</p>
            <h2>{result.winner === 'Defender' ? '情報資産を守りました' : result.winner === 'Attacker' ? '防衛線を突破しました' : '対戦が終了しました'}</h2>
            <div className="manual-divider" />
            <p className="manual-description">
              {result.winner
                ? `勝者：${result.winner === 'Defender' ? '防衛側' : '攻撃側'}${result.mySide ? `　／　あなた：${won ? '勝利' : '敗北'}` : ''}`
                : '対戦結果の詳細はこのセッションから確認できません。'}
            </p>
            <dl className="result-stats">
              <div><dt>最終ターン</dt><dd>{result.turn ?? '—'}</dd></div>
              <div><dt>コアサーバーへの攻撃</dt><dd>{result.coreHits !== undefined ? `${result.coreHits}回` : '—'}</dd></div>
              <div><dt>部屋番号</dt><dd>{result.roomId ?? '—'}</dd></div>
            </dl>
            {result.roomId && result.playerToken && <button className="manual-button create-button" onClick={() => navigate(`/room/${encodeURIComponent(result.roomId!)}/company`)}>
              <span>企業インフラの記録を見る</span><span className="button-arrow">→</span>
            </button>}
            <button className="manual-button create-button" onClick={() => void returnToLobby()} disabled={loading}>
              <span>{loading ? 'RETURNING TO LOBBY...' : 'ロビーへ戻る'}</span>
              <span className="button-arrow">→</span>
            </button>
            {error && <p role="alert" className="api-error">{error}</p>}
          </div>
          <div className="paper-footer"><span>CRACKER VS COMPANY</span><span>FINAL REPORT</span></div>
        </article>

        <button className="desk-back-button" onClick={() => void returnToLobby()} disabled={loading}>
          ← {loading ? 'ロビーへ移動中…' : 'ロビーへ戻る'}
        </button>
      </section>

      <footer className="footer desk-footer">
        <span>CRACKER VS COMPANY</span>
        <span>INTERNAL BATTLE DOCUMENT / 2026</span>
      </footer>
    </main>
  )
}
