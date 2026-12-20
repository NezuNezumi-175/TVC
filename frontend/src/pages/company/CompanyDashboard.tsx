import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getCompanyLogs, getCompanySnapshot, loadPlayerToken, type CompanyLog, type CompanySnapshot } from "../../services/hexGameApi";
import CompanyNetworkMap from "./CompanyNetworkMap";
import "./CompanyDashboard.css";

const statusText = { online: "稼働中", degraded: "性能低下", offline: "停止", maintenance: "メンテナンス", compromised: "侵害（シミュレーション）" };

export default function CompanyDashboard() {
  const { roomId = "" } = useParams();
  const isLocalDevelopmentHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const companyFrontendBase = import.meta.env.DEV || isLocalDevelopmentHost ? "http://127.0.0.1:5174" : "";
  const companyGameOrigin = encodeURIComponent(window.location.origin);
  const [snapshot, setSnapshot] = useState<CompanySnapshot | null>(null);
  const [logs, setLogs] = useState<CompanyLog[]>([]);
  const [logLevel, setLogLevel] = useState("");
  const [logQuery, setLogQuery] = useState("");
  const [activeLogQuery, setActiveLogQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const token = loadPlayerToken(roomId);
    if (!token) { setError("この部屋のプレイヤー情報が見つかりません。"); return; }
    let active = true;
    const refresh = () => void Promise.all([
      getCompanySnapshot(roomId, token),
      getCompanyLogs(roomId, token, { level: logLevel, q: activeLogQuery }),
    ])
      .then(([data, logData]) => { if (active) { setSnapshot(data); setLogs(logData.logs); setError(""); } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "企業状態を取得できませんでした。"); });
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [roomId, logLevel, activeLogQuery]);

  const onlineCount = snapshot?.nodes.filter((node) => node.status === "online").length ?? 0;
  const availability = snapshot?.nodes.length ? Math.round(snapshot.nodes.reduce((sum, node) => sum + node.availability, 0) / snapshot.nodes.length) : 0;
  const edgeLoad = Math.max(0, ...(snapshot?.nodes.filter((node) => ["internet", "dns", "waf", "web"].includes(node.id)).map((node) => node.simulatedLoad) ?? []));
  const dataIncident = snapshot?.incidents.find((incident) => incident.status === "OPEN" && ["database", "file", "backup"].includes(incident.nodeId));
  const dataAttack = Boolean(snapshot?.lastSimulation && snapshot.lastSimulation.coreHits > 0 && Number(snapshot.lastSimulation.pieceCounts.Attack ?? 0) > 0);
  const affectedCount = snapshot?.nodes.filter((node) => node.status === "degraded" || node.status === "offline").length ?? 0;

  return <main className="company-dashboard">
    <header className="company-header">
      <div><p className="company-eyebrow">CRACKER VS COMPANY / ROOM {roomId}</p><h1>企業インフラ監視</h1></div>
      <div className="company-header-actions"><Link to={`/room/${encodeURIComponent(roomId)}`}>ゲームに戻る</Link><a href={`${companyFrontendBase}/rooms/${encodeURIComponent(roomId)}/virtual_company/home?gameOrigin=${companyGameOrigin}`}>社内管理システムを開く</a></div>
    </header>
    <p className="company-data-note">ネットワーク負荷と稼働率はゲーム内のシミュレーション値です。API応答時間とD1レコード数は実際に測定・取得した値です。</p>
    {error && <p className="company-error" role="alert">{error}</p>}
    {!snapshot && !error && <p>企業状態を読み込んでいます…</p>}
    {snapshot && <>
      {(edgeLoad >= 60 || dataIncident || dataAttack || affectedCount > 0) && <section className="monitoring-impact-alerts" aria-live="polite" aria-label="シミュレーション障害">
        {edgeLoad >= 60 && <article className={edgeLoad >= 75 ? "impact-critical" : "impact-warning"}><b>外部接続の負荷上昇</b><span>DDoS等の通信圧力によりGateway・WAF・Webの負荷が{edgeLoad}%です。社内ポータルや公開サービスの応答遅延が想定されます。</span></article>}
        {(dataIncident || dataAttack) && <article className="impact-critical"><b>{dataAttack ? "データ領域へのランサムウェア相当の攻撃リスク" : "データ領域で障害を検知"}</b><span>{dataIncident?.title ?? "コア被害とAttack駒を検知しました。DatabaseやFile Serverの利用・復旧状況を確認してください。"}</span></article>}
        {affectedCount > 0 && <p>{affectedCount}ノードで性能低下または停止を検知しています。詳細は下のネットワークマップとインシデント一覧を確認してください。</p>}
      </section>}
      <section className="company-summary" aria-label="企業システム概要">
        <article><span>オンラインノード</span><strong>{onlineCount} / {snapshot.nodes.length}</strong></article>
        <article><span>平均稼働率</span><strong>{availability}%</strong></article>
        <article><span>処理済みイベント</span><strong>{snapshot.lastSequence}</strong></article>
        <article><span>未解決インシデント</span><strong>{snapshot.incidents.filter((incident) => incident.status === "OPEN").length}</strong></article>
        <article><span>最終更新</span><strong>{new Date(snapshot.updatedAt).toLocaleTimeString("ja-JP")}</strong></article>
        <article><span>実測 API 応答時間</span><strong>{snapshot.runtime.responseTimeMs} ms</strong></article>
      </section>
      <section className="company-network">
        <h2>ネットワークマップ</h2>
        <p className="company-map-intro">外部接続からDMZ、社内業務、データ保管へ流れる代表的な企業ネットワークです。ノードの色と負荷は現在のシミュレーション状態を示します。</p>
        <CompanyNetworkMap nodes={snapshot.nodes} connections={snapshot.connections} simulation={snapshot.lastSimulation} />
      </section>
      <section className="company-network">
        <h2>盤面から企業状態への変換</h2>
        {!snapshot.lastSimulation ? <p>確定した盤面データを待っています。</p> : <>
          <p className="company-data-note">ルール v{snapshot.lastSimulation.rulesVersion} / {snapshot.lastSimulation.turn}ターン目。負荷はシミュレーション点で、max(0, 圧力 − 防御効果) を0〜100に収めています。</p>
          <div className="company-piece-counts">
            {Object.entries(snapshot.lastSimulation.pieceCounts).filter(([, count]) => count > 0).map(([piece, count]) => <span key={piece}>{piece} <b>{count}</b></span>)}
            <span>コア被害 <b>{snapshot.lastSimulation.coreHits}</b></span>
            <span>バックアップ残数 <b>{snapshot.lastSimulation.backupCount}/3</b></span>
          </div>
          <div className="company-rule-table" role="table" aria-label="ノードごとのシミュレーション計算">
            <div className="company-rule-row company-rule-head" role="row"><span>ノード</span><span>圧力</span><span>防御効果</span><span>負荷</span><span>状態</span></div>
            {snapshot.lastSimulation.nodes.map((node) => <div className="company-rule-row" role="row" key={node.nodeId}>
              <strong>{snapshot.nodes.find((item) => item.id === node.nodeId)?.name ?? node.nodeId}</strong><span>{node.pressure}</span><span>−{node.mitigation}</span><b>{node.load}%</b><span>{statusText[node.status as keyof typeof statusText] ?? node.status}</span>
            </div>)}
          </div>
        </>}
      </section>
      <section className="company-network">
        <h2>企業データベース</h2>
        <p className="company-data-note">Room専用D1に保存した架空の業務データです。</p>
        <div className="company-summary">
          <article><span>仮想社員</span><strong>{snapshot.database.users}</strong></article>
          <article><span>仮想注文</span><strong>{snapshot.database.orders}</strong></article>
          <article><span>仮想文書</span><strong>{snapshot.database.documents}</strong></article>
          <article><span>イベント履歴</span><strong>{snapshot.database.eventHistory}</strong></article>
        </div>
      </section>
      <section className="company-network">
        <h2>インシデント</h2>
        {snapshot.incidents.length === 0 ? <p>インシデントはありません。</p> : <div className="company-events">
          {[...snapshot.incidents].reverse().map((incident) => <article key={incident.id}>
            <span className={`company-severity severity-${incident.severity.toLowerCase()}`}>{incident.severity}</span>
            <strong>{incident.title}</strong><span>{incident.status === "OPEN" ? "未解決" : "解決済み"}</span>
            <time>{new Date(incident.createdAt).toLocaleString("ja-JP")}</time>
          </article>)}
        </div>}
        <h2>最近のイベントログ</h2>
        <form className="company-log-filters" onSubmit={(event) => { event.preventDefault(); setActiveLogQuery(logQuery); }}>
          <label>レベル<select value={logLevel} onChange={(event) => setLogLevel(event.target.value)}><option value="">すべて</option><option value="INFO">INFO</option><option value="WARN">WARN</option><option value="ERROR">ERROR</option></select></label>
          <label>キーワード<input value={logQuery} onChange={(event) => setLogQuery(event.target.value)} maxLength={120} placeholder="イベント・メッセージを検索" /></label>
          <button type="submit">検索</button>
        </form>
        <div className="company-events">
          {logs.length === 0 ? <p>一致するログはありません。</p> : logs.map((log) => <article key={log.id}>
            <span className={`company-severity severity-${log.level.toLowerCase()}`}>{log.level}</span>
            <strong>{log.category}</strong><span>{log.message}</span><time>{new Date(log.timestamp).toLocaleTimeString("ja-JP")}</time>
          </article>)}
        </div>
      </section>
    </>}
  </main>;
}
