import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { businessApi, loadCompanySession, logoutCompany, type BusinessResource, type CompanySession } from "../shared/api/company-api";
import { sectionItems, resourceDefinitions, type AdminSection, type Row } from "../features/business-resources/config";
import { CompanySidebar } from "./CompanySidebar";
import { DashboardView } from "../features/dashboard/DashboardView";
import { ResourceView } from "../features/business-resources/ResourceView";
import { CompanyView } from "../features/company-profile/CompanyView";
import { AuditView } from "../features/audit/AuditView";
import { AuthView } from "../features/auth/AuthView";
import { StaffView } from "../features/staff/StaffView";
import "./company-home.css";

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
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [company, setCompany] = useState<Row>({ name: "NTC西日本", industry: "情報通信・サイバーセキュリティ", location: "西日本", email: "", founded_on: "", description: "TVC（テクノロジーバーチャルカバー）を活用し、社員とともに情報資産を守る企業です。過去の情報漏洩を教訓に、ゼロトラストと最小権限に基づく防御体制の定着を進めています。" });
  const resource = section in resourceDefinitions ? section as BusinessResource : null;

  useEffect(() => {
    if (new URLSearchParams(window.location.hash.slice(1)).has("player_token")) history.replaceState(null, "", `${location.pathname}${location.search}`);
  }, []);

  useEffect(() => { let live = true; setAuthChecked(false); setSession(null); void loadCompanySession(roomId).then((result) => { if (live) setSession(result); }).catch(() => {}).finally(() => { if (live) setAuthChecked(true); }); return () => { live = false; }; }, [roomId]);

  const refresh = useCallback(async () => {
    if (!session) return;
    setError("");
    try {
      if (section === "dashboard") setSummary(await businessApi<Row>(roomId, "dashboard"));
      else if (section === "company") { const result = await businessApi<{ company: Row | null }>(roomId, "company"); setCompany(result.company ?? company); }
      else if (section === "audit") { const result = await businessApi<{ items: Row[] }>(roomId, "audit"); setItems(result.items); }
      else if (resource) { const result = await businessApi<{ items: Row[] }>(roomId, resource, { query: { q: query } }); setItems(result.items); }
    } catch (e) { setError(e instanceof Error ? e.message : "取得に失敗しました"); }
  }, [session, roomId, section, resource, query]);

  useEffect(() => { void refresh(); }, [refresh]);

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

  return <main className="company-dashboard">
    <header className="company-header">
      <a className="company-brand" href={`${gameFrontendBase}/room/${encodeURIComponent(roomId)}`} aria-label="NTC西日本・ゲームに戻る"><span className="brand-mark">N</span><span><b>NTC西日本</b><small>SECURITY WORKSPACE</small></span></a>
      <div className="company-header-actions"><span className="room-chip"><i /> ROOM {roomId}</span><span className="account-chip"><b>{session.user.display_name}</b><small>{session.roleLabel}</small></span><button className="logout-button" onClick={() => void onLogout()}>ログアウト</button><a href={`${gameFrontendBase}/room/${encodeURIComponent(roomId)}/company`}>インフラ監視 <span>↗</span></a><a className="back-link" href={`${gameFrontendBase}/room/${encodeURIComponent(roomId)}`}>ゲームに戻る</a></div>
    </header>
    <div className="company-admin-layout">
      <CompanySidebar section={section} onNavigate={navigate} permissions={visibleSections} isOwner={isOwner} />
      <section className="company-admin-content">
        <div className="page-heading"><div><p className="company-eyebrow">WORKSPACE / {title.toUpperCase()}</p><h1>{section === "dashboard" ? "おかえりなさい" : title}</h1><p>{section === "dashboard" ? "会社の状況をひと目で確認できます。" : `${title}の情報と日々の業務を管理します。`}</p></div><span className="today-chip">●　運用中</span></div>
        {error && <p className="company-error" role="alert">{error}</p>}
        {section === "dashboard" && <DashboardView summary={summary} permissions={visibleSections} onNavigate={navigate} />}
        {resource && <ResourceView resource={resource} items={items} query={query} editing={editing} busy={busy} canWrite={session.writePermissions.includes(resource)} onQuery={setQuery} onRefresh={() => void refresh()} onEdit={setEditing} onSave={(body) => void save(body)} onOperate={(row, action, method, body) => void operate(row, action, method, body)} />}
        {section === "company" && <CompanyView company={company} editing={editing} busy={busy} canWrite={session.writePermissions.includes("company")} onEdit={setEditing} onSave={(body) => void save(body)} />}
        {section === "audit" && <AuditView items={items} />}
        {section === "staff" && isOwner && <StaffView roomId={roomId} />}
      </section>
    </div>
    <footer className="company-footer"><span>NTC西日本 · TVC SECURITY WORKSPACE</span><span>{session.user.display_name} · Room {roomId}</span></footer>
  </main>;
}
