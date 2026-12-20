import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  connectHexRoomSocket,
  setHexReady,
  startHexGame,
  setHexRematchReady,
  leaveHexRoom,
  getHexGame,
  clearPlayerSession,
} from "../../services/hexGameApi";
import type { HexRoomView, GameView, Side } from "../../types/hexGame";
import HexGameScreen from "../../features/hex-board/hexGameScreen";
import footmanImage from "../../assets/footman.webp";
import businessmanImage from "../../assets/businessman.webp";

import "./RoomPage.css";

export default function RoomPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();

  const [room, setRoom] = useState<HexRoomView | null>(null);
  const [game, setGame] = useState<GameView | null>(null);
  const [playerToken, setPlayerToken] = useState("");
  const [role, setRole] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // プレイヤー情報を取得
  useEffect(() => {
    if (!roomId) return;

    const token = sessionStorage.getItem(`cvc:${roomId}:token`);
    const savedRole = sessionStorage.getItem(`cvc:${roomId}:role`);

    if (!token || !savedRole) {
      setError("プレイヤー情報が見つかりません。");
      return;
    }

    setPlayerToken(token);
    setRole(savedRole);
  }, [roomId]);

  // ==========================================
  // WebSocketによるリアルタイム同期
  // ==========================================
  useEffect(() => {
    if (!roomId || !playerToken) return;

    let active = true;

    const socket = connectHexRoomSocket(
      roomId,
      playerToken,

      // 部屋情報を受信したとき
      (data) => {
        if (!active) return;

        setRoom(data);
        setError("");
        if (data.started) {
          void getHexGame(roomId, playerToken)
            .then((updatedGame) => {
              if (active) setGame(updatedGame);
            })
            .catch((reason: unknown) => {
              if (active) {
                setError(
                  reason instanceof Error
                    ? reason.message
                    : "ゲーム情報を取得できませんでした",
                );
              }
            });
        }
      },

      // 通信エラー
      (message) => {
        if (!active) return;

        setError(message);
      },
    );

    return () => {
      active = false;
      socket.close();
    };
  }, [roomId, playerToken]);

  // ゲーム開始後、まだ game ステートが空なら一度取得する
  useEffect(() => {
    if (!roomId || !playerToken || !room?.started || game) return;

    let active = true;
    void getHexGame(roomId, playerToken)
      .then((initialGame) => {
        if (active) setGame(initialGame);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "ゲーム情報の取得に失敗しました",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [roomId, playerToken, room?.started, game]);

  useEffect(() => {
    if (!roomId || !playerToken || !room?.game?.winner) return;
    navigate('/ending', {
      replace: true,
      state: {
        winner: room.game.winner,
        roomId,
        playerToken,
        turn: room.game.turn,
        coreHits: room.game.core_hits,
        mySide: role === 'host' ? 'Attacker' : 'Defender',
      },
    });
  }, [navigate, playerToken, role, room?.game?.core_hits, room?.game?.turn, room?.game?.winner, roomId]);

  // 自分の準備状態
  const myReady =
    role === "host"
      ? (room?.host_ready ?? false)
      : (room?.guest_ready ?? false);

  // 相手の参加・準備状態
  const opponentJoined = role === "host" ? (room?.guest_joined ?? false) : true;

  const opponentReady =
    role === "host"
      ? (room?.guest_ready ?? false)
      : (room?.host_ready ?? false);

  const bothReady =
    room !== null && room.guest_joined && room.host_ready && room.guest_ready;

  // 準備状態変更
  const handleReady = async () => {
    if (!roomId || !playerToken || !room) return;

    try {
      setLoading(true);
      setError("");

      const updatedRoom = await setHexReady(roomId, playerToken, !myReady);
      setRoom(updatedRoom);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "準備状態の変更に失敗しました",
      );
    } finally {
      setLoading(false);
    }
  };

  // ゲーム開始
  const handleStart = async () => {
    if (!roomId || !playerToken || role !== "host" || !bothReady) {
      return;
    }

    try {
      setLoading(true);
      setError("");

      const updatedRoom = await startHexGame(roomId, playerToken);
      setRoom(updatedRoom);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ゲーム開始に失敗しました");
    } finally {
      setLoading(false);
    }
  };

  const handleRematch = async () => {
    if (!roomId || !playerToken || !room) return;
    try {
      setLoading(true);
      setError("");
      const updated = await setHexRematchReady(
        roomId,
        playerToken,
        !myRematchReady,
      );
      setRoom(updated);
      if (updated.game && !updated.game.winner) {
        const refreshed = await getHexGame(roomId, playerToken);
        setGame(refreshed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "再戦の選択に失敗しました");
    } finally {
      setLoading(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!roomId || !playerToken || loading) return;
    try {
      setLoading(true);
      setError("");
      await leaveHexRoom(roomId, playerToken);
      clearPlayerSession(roomId);
      navigate("/lobby");
    } catch (err) {
      setError(err instanceof Error ? err.message : "部屋の退出に失敗しました");
    } finally {
      setLoading(false);
    }
  };

  const myRematchReady =
    role === "host"
      ? (room?.host_rematch_ready ?? false)
      : (room?.guest_rematch_ready ?? false);
  const opponentRematchReady =
    role === "host"
      ? (room?.guest_rematch_ready ?? false)
      : (room?.host_rematch_ready ?? false);

  if (
    room?.started &&
    room.game &&
    playerToken &&
    (role === "host" || role === "guest")
  ) {
    const mySide: Side = role === "host" ? "Attacker" : "Defender";

    if (room.game.winner) {
      return (
        <main className="app result-screen">
          <header className="header">
            <div className="logo">
              C<span>×</span>C
            </div>
            <div className="header-label">オンライン対戦</div>
          </header>
          <section className="result-panel" aria-labelledby="result-title">
            <p className="eyebrow">対戦結果　{room.room_id}</p>
            <h1 id="result-title">
              {room.game.winner === mySide ? "勝利" : "敗北"}
            </h1>
            <p className="result-message">
              {room.game.winner === mySide
                ? "あなたの勝利です！"
                : "あなたの敗北です。"}
            </p>
            <div className="result-stats">
              <span>
              最終ターン<strong>{room.game.turn}</strong>
              </span>
              <span>
              コアサーバーへの攻撃<strong>{room.game.core_hits}回</strong>
              </span>
            </div>
            {room.game.winner === "Attacker" && mySide === "Attacker" && room.game.core_hits >= 3 && <section className="core-exfil-terminal" aria-label="攻撃者端末の架空データ流出ログ">
              <header><span>ATTACKER WORKSTATION / SIMULATION</span><b>● DATA STREAM</b></header>
              <h2>コアへのアクセス成立 — サンプル閲覧履歴を転送中</h2>
              <div className="core-exfil-stream"><p><time>09:41:08</time><code>portal.northstar.example / dashboard</code><b>CAPTURED</b></p><p><time>09:41:09</time><code>hr.northstar.example / training-calendar</code><b>CAPTURED</b></p><p><time>09:41:10</time><code>crm.northstar.example / demo-customer</code><b>CAPTURED</b></p><p><time>09:41:11</time><code>vpn.northstar.example / sign-in</code><b>CAPTURED</b></p></div>
              <small>画面演出用に生成した架空の閲覧履歴です。実際のブラウザー履歴・個人データは取得していません。</small>
            </section>}
            <button
              className="start-game-button"
              disabled={loading}
              onClick={() => void handleRematch()}
            >
              {myRematchReady ? "再戦の選択を取り消す" : "もう一度対戦する"}
            </button>
            <p className="room-message" aria-live="polite">
              {myRematchReady
                ? opponentRematchReady
                  ? "新しいゲームを準備しています…"
                  : "相手の再戦選択を待っています。"
                : opponentRematchReady
                  ? "相手は再戦を希望しています。"
                  : "再戦するか、ロビーへ戻るか選んでください。"}
            </p>
            <button
              className="back-button"
              disabled={loading}
              onClick={() => void handleLeaveRoom()}
            >
              {loading ? "退出中..." : "ロビーへ戻る"}
            </button>
            {error && (
              <p role="alert" className="api-error">
                {error}
              </p>
            )}
          </section>
          <footer className="footer">
            <span>CRACKER VS COMPANY</span>
            <span>ブラウザ版</span>
          </footer>
        </main>
      );
    }

    if (!game) {
      return (
        <main className="app">
          <p className="room-message">ゲーム画面を準備しています…</p>
          {error && (
            <p role="alert" className="api-error">
              {error}
            </p>
          )}
        </main>
      );
    }

    return (
      <HexGameScreen
        roomId={room.room_id}
        playerToken={playerToken}
        mySide={mySide}
        game={game}
        onGameUpdate={setGame}
        onOpenCompany={() => navigate(`/room/${encodeURIComponent(room.room_id)}/company`)}
      />
    );
  }

  return (
    <main className="app room-app">
      <div className="room-background" aria-hidden="true" />
      <header className="header room-header">
        <div className="logo room-logo" aria-label="TVC">
          <span className="logo-red">T</span><span className="logo-gray">V</span><span className="logo-blue">C</span>
        </div>
        <div className="header-label">オンライン対戦</div>
      </header>

      <section className="room-screen">
        <div className="room-characters" aria-hidden="true">
          <img className="room-character room-character-left" src={footmanImage} alt="" />
          <img className="room-character room-character-right" src={businessmanImage} alt="" />
        </div>
        <div className="room-heading">
          <p className="eyebrow">対戦ルーム</p>
          <h1>対戦の準備</h1>
          <p>相手が参加したら、2人とも「準備完了」を押してください。</p>
        </div>

        <div className="room-id-panel">
          <span>部屋番号（相手に共有してください）</span>
          <strong>{roomId}</strong>
        </div>

        {room && (
          <>
            <div className="player-slots">
              <div className="player-slot">
                <span className="player-role">
                  {role === "host" ? "HOST" : "GUEST"}
                </span>

                <div className="player-icon">{role === "host" ? "H" : "G"}</div>

                <h2>あなた</h2>

                <span className={`player-status ${myReady ? "ready" : ""}`}>
                  {myReady ? "準備完了" : "準備中"}
                </span>
              </div>

              <div className="versus">VS</div>

              <div className="player-slot">
                <span className="player-role">
                  {role === "host" ? "GUEST" : "HOST"}
                </span>

                <div className="player-icon guest">
                  {opponentJoined ? (role === "host" ? "G" : "H") : "?"}
                </div>

                <h2>{opponentJoined ? "対戦相手" : "参加者を待っています"}</h2>

                <span
                  className={`player-status ${opponentReady ? "ready" : ""}`}
                >
                  {!opponentJoined
                    ? "未参加"
                    : opponentReady
                      ? "準備完了"
                      : "準備中"}
                </span>
              </div>
            </div>

            <div className="room-actions">
              <button
                className="room-button"
                onClick={handleReady}
                disabled={loading || room.started}
              >
                  {myReady ? "準備を取り消す" : "準備完了にする"}
              </button>

              {role === "host" && (
                <button
                  className="start-game-button"
                  disabled={loading || !bothReady || room.started}
                  onClick={handleStart}
                >
                  {room.started ? "対戦を開始しました" : "対戦を開始する"}
                </button>
              )}

              <p className="room-message">
                {room.started
                  ? "ゲームが開始されました。"
                  : !opponentJoined
                    ? "対戦相手の参加を待っています。"
                    : bothReady
                      ? "全員の準備が完了しました。ホストはゲームを開始できます。"
                      : "両プレイヤーの準備完了を待っています。"}
              </p>
            </div>
          </>
        )}

        {!room && !error && (
          <p className="room-message">部屋の情報を読み込んでいます…</p>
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
          {loading ? "退出しています…" : "← ロビーへ戻る"}
        </button>
      </section>

      <footer className="footer room-footer">
        <span>CRACKER VS COMPANY</span>
        <span>ブラウザ版</span>
      </footer>
    </main>
  );
}
