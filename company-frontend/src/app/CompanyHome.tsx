import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useParams } from "react-router-dom";
import { businessApi, loadCompanySession, loadSimulationImpact, logoutCompany, type BusinessResource, type CompanySession, type CompanySimulationImpact } from "../shared/api/company-api";
import { sectionItems, resourceDefinitions, type AdminSection, type Row } from "../features/business-resources/config";
import { CompanySidebar } from "./CompanySidebar";
import { DashboardView } from "../features/dashboard/DashboardView";
import { ResourceView } from "../features/business-resources/ResourceView";
import { CompanyView } from "../features/company-profile/CompanyView";
import { AuditView } from "../features/audit/AuditView";
import { AuthView } from "../features/auth/AuthView";
import { StaffView } from "../features/staff/StaffView";
import "./company-home.css";
import "./simulation-impact.css";

function portalDelayFor(impact: CompanySimulationImpact | null) {
  if (!impact) return 0;
  const exposedNodes = impact.nodes.filter((node) => ["internet", "dns", "waf", "web"].includes(node.id));
  if (exposedNodes.some((node) => node.status === "offline")) return 1800;
  const load = Math.max(0, ...exposedNodes.map((node) => node.simulatedLoad));
  if (load >= 90) return 1600;
  if (load >= 75) return 1100;
  if (load >= 60) return 650;
  if (load >= 45) return 250;
  return 0;
}

function resolveGameOrigin(value: string | null): string {
  if (!value) return "";
  try {
    const requested = new URL(value);
    const current = new URL(window.location.origin);
    const isLoopback = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1";
    const sameHost = requested.hostname === current.hostname;
    const localHosts = isLoopback(requested.hostname) && isLoopback(current.hostname);
    if (requested.protocol !== current.protocol || (!sameHost && !localHosts)) return "";
    return requested.origin;
  } catch {
    return "";
  }
}

export default function CompanyHome() {
  const { roomId = "" } = useParams();
  const gameFrontendBase = resolveGameOrigin(new URLSearchParams(window.location.search).get("gameOrigin"))
    || resolveGameOrigin(document.referrer);
  const [session, setSession] = useState<CompanySession | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [section, setSection] = useState<AdminSection>("dashboard");
  const [items, setItems] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Row | null>(null);
  const [impact, setImpact] = useState<CompanySimulationImpact | null>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sectionLoading, setSectionLoading] = useState(false);
  const [spoofMailVisible, setSpoofMailVisible] = useState(false);
  const [spoofSiteOpen, setSpoofSiteOpen] = useState(false);
  const [ransomwareLock, setRansomwareLock] = useState<{ eventId: string; duration: number } | null>(null);
  const [defenseNotice, setDefenseNotice] = useState("");
  const seenSimulationEvent = useRef<string | null>(null);
  const trojanMailSeen = useRef(false);
  const [company, setCompany] = useState<Row>({ name: "NTC西日本", industry: "情報通信・サイバーセキュリティ", location: "西日本", email: "", founded_on: "", description: "TVC（テクノロジーバーチャルカバー）を活用し、社員とともに情報資産を守る企業です。過去の情報漏洩を教訓に、ゼロトラストと最小権限に基づく防御体制の定着を進めています。" });
  const resource = section in resourceDefinitions ? section as BusinessResource : null;

  useEffect(() => {
    if (new URLSearchParams(window.location.hash.slice(1)).has("player_token")) history.replaceState(null, "", `${location.pathname}${location.search}`);
  }, []);

  useEffect(() => { let live = true; setAuthChecked(false); setSession(null); void loadCompanySession(roomId).then((result) => { if (live) setSession(result); }).catch(() => {}).finally(() => { if (live) setAuthChecked(true); }); return () => { live = false; }; }, [roomId]);

  const refresh = useCallback(async () => {
    if (!session) return;
    setError(""); setSectionLoading(true);
    try {
      const currentImpact = await loadSimulationImpact(roomId);
      setImpact(currentImpact);
      const delay = portalDelayFor(currentImpact);
      if (delay > 0) await new Promise((resolve) => window.setTimeout(resolve, delay));
      if (section === "dashboard") setSummary(await businessApi<Row>(roomId, "dashboard"));
      else if (section === "company") { const result = await businessApi<{ company: Row | null }>(roomId, "company"); setCompany(result.company ?? company); }
      else if (section === "audit") { const result = await businessApi<{ items: Row[] }>(roomId, "audit"); setItems(result.items); }
      else if (resource) { const result = await businessApi<{ items: Row[] }>(roomId, resource, { query: { q: query } }); setItems(result.items); }
    } catch (e) { setError(e instanceof Error ? e.message : "取得に失敗しました"); }
    finally { setSectionLoading(false); }
  }, [session, roomId, section, resource, query]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!session) return;
    let live = true;
    const update = () => void loadSimulationImpact(roomId).then((next) => { if (live) setImpact(next); }).catch(() => {});
    update();
    const timer = window.setInterval(update, 5000);
    return () => { live = false; window.clearInterval(timer); };
  }, [session, roomId]);

  useEffect(() => {
    const simulation = impact?.lastSimulation;
    if (!simulation || seenSimulationEvent.current === simulation.eventId) return;
    seenSimulationEvent.current = simulation.eventId;
    const attacks = simulation.attackEvents;
    const counts = simulation.pieceCounts;
    if (Number(counts.Trojan ?? 0) > 0 && !trojanMailSeen.current) { setSpoofMailVisible(true); trojanMailSeen.current = true; }
    if (Number(counts.Trojan ?? 0) === 0) trojanMailSeen.current = false;
    const coreHit = attacks.some((attack) => attack.side === "Attacker" && attack.outcome === "core-hit");
    if (coreHit && Number(counts.Attack ?? 0) > 0) {
      const antivirus = Number(counts.AntiVirus ?? 0);
      const secure = Number(counts.Secure ?? 0);
      const duration = antivirus > 0 ? 1500 : secure > 0 ? 2300 : 4000;
      setRansomwareLock({ eventId: simulation.eventId, duration });
      setDefenseNotice(antivirus > 0 ? "AntiVirusが暗号化プロセスを検知。隔離処理を開始しました。" : secure > 0 ? "通信解析が異常を検知。対応チームへ通知しました。" : "データ領域への攻撃が成功しました。復旧手段を確認してください。");
    }
    const stoppedByBarrier = attacks.find((attack) => attack.side === "Attacker" && ["barrier", "blocked"].includes(attack.outcome ?? ""));
    const defenderStopped = attacks.find((attack) => attack.side === "Defender" && attack.outcome === "destroyed");
    if (stoppedByBarrier?.barrierPiece === "Backup") setDefenseNotice("Backupがデータ領域への攻撃を受け止めました。保存データの復旧手段を維持しています。");
    else if (defenderStopped) setDefenseNotice(`${defenderStopped.sourcePiece ?? "防御システム"}が${defenderStopped.destroyedPiece ?? "攻撃駒"}を排除しました。侵害の拡大を抑えています。`);
    else if (!coreHit && Number(counts.DDoS ?? 0) > 0 && Number(counts.DDoSScrubbing ?? 0) > 0) setDefenseNotice("DDoSスクラビングが悪性通信を選別しています。表示負荷は防御後に残った圧力です。");
  }, [impact]);

  useEffect(() => {
    if (!ransomwareLock) return;
    const timer = window.setTimeout(() => setRansomwareLock(null), ransomwareLock.duration);
    return () => window.clearTimeout(timer);
  }, [ransomwareLock]);

  const save = async (body: Row) => {
    if (!session) return;
    setBusy(true); setError("");
    try {
      if (section === "company") await businessApi(roomId, "company", { method: "PUT", body });
      else if (resource) await businessApi(roomId, resource, { method: editing?.id ? "PUT" : "POST", id: editing?.id as string | undefined, body });
      setEditing(null); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "保存に失敗しました"); }
    finally { setBusy(false); }
  };

  const operate = async (row: Row, action: string, method = "POST", body: Row = {}) => {
    if (!session || !resource) return;
    if (!window.confirm("この操作を実行しますか？")) return;
    try { await businessApi(roomId, resource, { method, id: String(row.id), action, body }); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "更新に失敗しました"); }
  };

  const navigate = (next: AdminSection) => { setSection(next); setEditing(null); setQuery(""); };
  const title = sectionItems.find((item) => item.id === section)?.title ?? "管理";

  if (!authChecked) return <main className="auth-page"><div className="auth-loading">社内アカウントを確認しています…</div></main>;
  if (!session) return <AuthView roomId={roomId} onAuthenticated={(next) => { setSession(next); setAuthChecked(true); }} />;
  const visibleSections = session.permissions;
  const isOwner = session.user.role === "owner";
  const onLogout = async () => { await logoutCompany().catch(() => undefined); setSession(null); setSection("dashboard"); };
  const portalDelayMs = portalDelayFor(impact);
  const edgeNodes = impact?.nodes.filter((node) => ["internet", "dns", "waf", "web"].includes(node.id)) ?? [];
  const edgeLoad = Math.max(0, ...edgeNodes.map((node) => node.simulatedLoad));
  const edgeOffline = edgeNodes.some((node) => node.status === "offline");
  const dataNodes = impact?.nodes.filter((node) => ["database", "file", "backup"].includes(node.id)) ?? [];
  const dataIncident = impact?.incidents.find((incident) => ["database", "file", "backup"].includes(incident.nodeId));
  const dataOffline = dataNodes.some((node) => ["database", "file"].includes(node.id) && node.status === "offline");
  const backupOffline = dataNodes.some((node) => node.id === "backup" && node.status === "offline");
  const dataAttack = Boolean(impact?.lastSimulation && impact.lastSimulation.coreHits > 0 && Number(impact.lastSimulation.pieceCounts.Attack ?? 0) > 0);
  const hasDataImpact = Boolean(dataIncident || dataOffline || backupOffline || dataAttack);
  const affectedNodes = impact?.nodes.filter((node) => node.status === "degraded" || node.status === "offline") ?? [];
  const activeDefenses = [
    ["FW", "FW"], ["DDoSScrubbing", "DDoSスクラビング"], ["Vpn", "VPN"], ["Secure", "通信解析"], ["AntiVirus", "AntiVirus"], ["Backup", "Backup"],
  ].filter(([kind]) => Number(impact?.lastSimulation?.pieceCounts[kind] ?? 0) > 0).map(([, label]) => label);
  const phishingIsDetected = Number(impact?.lastSimulation?.pieceCounts.Secure ?? 0) > 0 || Number(impact?.lastSimulation?.pieceCounts.AntiVirus ?? 0) > 0 || Number(impact?.lastSimulation?.pieceCounts.FW ?? 0) > 0;
  const openSpoofLink = () => {
    if (phishingIsDetected) {
      setDefenseNotice("不審な配送メールのリンクを検知し、偽サイトへの接続を遮断しました。");
      setSpoofMailVisible(false);
      return;
    }
    setSpoofMailVisible(false);
    setSpoofSiteOpen(true);
  };

  return <main className="company-dashboard">
    <header className="company-header">
      <a className="company-brand" href={`${gameFrontendBase}/room/${encodeURIComponent(roomId)}`} aria-label="NTC西日本・ゲームに戻る"><span className="brand-mark">N</span><span><b>NTC西日本</b><small>SECURITY WORKSPACE</small></span></a>
      <div className="company-header-actions"><span className="room-chip"><i /> ROOM {roomId}</span><span className="account-chip"><b>{session.user.display_name}</b><small>{session.roleLabel}</small></span><button className="logout-button" onClick={() => void onLogout()}>ログアウト</button><a href={`${gameFrontendBase}/room/${encodeURIComponent(roomId)}/company`}>インフラ監視 <span>↗</span></a><a className="back-link" href={`${gameFrontendBase}/room/${encodeURIComponent(roomId)}`}>ゲームに戻る</a></div>
    </header>
      {(portalDelayMs > 0 || edgeOffline || hasDataImpact || affectedNodes.length > 0) && <section className="simulation-alert-stack" aria-live="polite" aria-label="ゲームシミュレーションによる社内システムへの影響">
      {(portalDelayMs > 0 || edgeOffline) && <article className={edgeOffline || edgeLoad >= 75 ? "simulation-alert is-critical" : "simulation-alert is-warning"}><span className="simulation-alert-icon">{edgeOffline ? "!" : "↗"}</span><div><strong>{edgeOffline ? "公開系システムの接続障害" : "大量通信による社内ポータルの応答遅延"}</strong><p>{edgeOffline ? "Gateway・WAF・Webのいずれかが停止しています。社内管理システムの接続が不安定です。" : `Gateway・DNS・WAF・Webの負荷上昇を反映し、画面のデータ取得に約${(portalDelayMs / 1000).toFixed(1)}秒の追加待ち時間を適用しています。負荷 ${edgeLoad}%。`}</p></div><span className="simulation-alert-tag">SIMULATION</span></article>}
      {defenseNotice && <article className="simulation-alert is-defended"><span className="simulation-alert-icon">✓</span><div><strong>防御システムの対応</strong><p>{defenseNotice}</p></div><button className="simulation-alert-dismiss" onClick={() => setDefenseNotice("")}>閉じる</button></article>}
      {hasDataImpact && <article className="simulation-alert is-critical"><span className="simulation-alert-icon">!</span><div><strong>{dataAttack ? "データ領域へのランサムウェア相当の攻撃リスク" : backupOffline && !dataOffline ? "復旧用バックアップが利用できません" : "データ領域のシステム障害"}</strong><p>{dataIncident?.title ?? (dataAttack ? "コア被害とAttack駒を検知しました。データの利用停止や復旧対応が必要になる想定です。" : backupOffline && !dataOffline ? "Backup Serverが停止しています。新たなデータ障害が起きた場合、復旧が難しくなる可能性があります。" : "Database・File Serverの状態を確認してください。")}</p><small>バックアップは侵入を防ぐものではなく、復旧に使う想定です。</small></div><span className="simulation-alert-tag">{dataIncident?.severity ?? "HIGH"}</span></article>}
      {affectedNodes.length > 0 && <article className={affectedNodes.some((node) => node.status === "offline") || affectedNodes.length >= 3 ? "simulation-alert is-critical" : "simulation-alert is-warning"}><span className="simulation-alert-icon">{affectedNodes.some((node) => node.status === "offline") ? "!" : "↗"}</span><div><strong>影響中のシステム {affectedNodes.length}件</strong><p>{affectedNodes.map((node) => `${node.name}（${node.status === "offline" ? "停止" : "性能低下"}）`).join("、")}</p></div><span className="simulation-alert-tag">SYSTEMS</span></article>}
    </section>}
    <div className="company-admin-layout">
      <CompanySidebar section={section} onNavigate={navigate} permissions={visibleSections} isOwner={isOwner} />
      <section className="company-admin-content">
        <div className="page-heading"><div><p className="company-eyebrow">WORKSPACE / {title.toUpperCase()}</p><h1>{section === "dashboard" ? "おかえりなさい" : title}</h1><p>{section === "dashboard" ? "会社の状況をひと目で確認できます。" : `${title}の情報と日々の業務を管理します。`}</p></div><span className={`today-chip ${portalDelayMs > 0 || hasDataImpact ? "is-disrupted" : ""}`}>{hasDataImpact ? "⚠ データ影響" : portalDelayMs > 0 ? "◌ 応答遅延" : "●　運用中"}</span></div>
        {error && <p className="company-error" role="alert">{error}</p>}
        {sectionLoading && <p className="simulation-loading" aria-live="polite">{portalDelayMs > 0 ? `シミュレーションされた応答遅延を適用中（約${(portalDelayMs / 1000).toFixed(1)}秒）…` : "社内データを取得しています…"}</p>}
        {impact?.lastSimulation && <div className="simulation-defense-strip"><b>防御状態</b>{activeDefenses.length ? activeDefenses.map((defense) => <span key={defense}>✓ {defense}</span>) : <span className="defense-none">盤面上の防御駒なし</span>}<small>表示はゲーム盤面に基づくシミュレーションです。</small></div>}
        {spoofMailVisible && <article className="sim-phishing-mail"><div className="sim-mail-top"><span>社内メール / 新着</span><button onClick={() => setSpoofMailVisible(false)}>閉じる</button></div><b>配送センター</b><small>notice@arnazon-delivery.example</small><p>ご注文の商品をお届けできませんでした。配送先を再確認してください。</p><button className="sim-mail-link" onClick={openSpoofLink}>配送状況を確認する ↗</button><span className="sim-mail-warning">このメールはゲーム内のTrojan駒を表す架空の訓練メールです。</span></article>}
        {section === "dashboard" && <DashboardView summary={summary} permissions={visibleSections} onNavigate={navigate} />}
        {resource && <ResourceView resource={resource} items={items} query={query} editing={editing} busy={busy} canWrite={session.writePermissions.includes(resource)} onQuery={setQuery} onRefresh={() => void refresh()} onEdit={setEditing} onSave={(body) => void save(body)} onOperate={(row, action, method, body) => void operate(row, action, method, body)} />}
        {section === "company" && <CompanyView company={company} editing={editing} busy={busy} canWrite={session.writePermissions.includes("company")} onEdit={setEditing} onSave={(body) => void save(body)} />}
        {section === "audit" && <AuditView items={items} />}
        {section === "staff" && isOwner && <StaffView roomId={roomId} />}
      </section>
    </div>
    {spoofSiteOpen && <div className="sim-spoof-overlay" role="dialog" aria-modal="true" aria-labelledby="sim-spoof-title"><section><span>外部サイトへの転送を検知</span><h2 id="sim-spoof-title">配送ログイン</h2><p>リンク先が正規サービスと異なります。</p><code>https://arnazon-delivery.example/sign-in</code><div className="sim-spoof-danger">偽サイトの可能性があります。認証情報を入力しないでください。</div><small>デモ表示です。実際の外部サイトには接続していません。</small><button onClick={() => setSpoofSiteOpen(false)}>画面を閉じる</button></section></div>}
    {ransomwareLock && <div className="sim-ransom-lock" role="alertdialog" aria-modal="true" aria-labelledby="sim-ransom-title"><section key={ransomwareLock.eventId} style={{ "--lock-duration": `${ransomwareLock.duration}ms` } as CSSProperties}><span>SECURITY INCIDENT / SIMULATED</span><h2 id="sim-ransom-title">ファイルへのアクセスが制限されました</h2><p>データ領域への攻撃を検知。暗号化の疑いがある処理を隔離しています。</p><code>RECOVERY STATUS: CHECKING BACKUP…</code><div className="sim-lock-progress"><i/></div><small>画面は数秒後に自動復旧します。この表示はゲーム内の被害を再現したものです。</small></section></div>}
    <footer className="company-footer"><span>NTC西日本 · TVC SECURITY WORKSPACE</span><span>{session.user.display_name} · Room {roomId}</span></footer>
  </main>;
}
