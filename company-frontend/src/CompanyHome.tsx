import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { businessApi, loadPlayerToken, type BusinessResource } from "./services/api";
import "./CompanyHome.css";

const sections: { id: BusinessResource | "dashboard" | "company" | "audit"; title: string }[] = [
  { id: "dashboard", title: "Dashboard" }, { id: "company", title: "会社情報" }, { id: "departments", title: "部署" }, { id: "employees", title: "社員" }, { id: "customers", title: "顧客" }, { id: "contracts", title: "契約" }, { id: "invoices", title: "請求" }, { id: "assets", title: "IT資産" }, { id: "services", title: "サービス" }, { id: "incidents", title: "インシデント" }, { id: "audit", title: "監査ログ" },
];
const definitions: Record<BusinessResource, { label: string; fields: [string, string, string?][] }> = {
  departments: { label: "部署", fields: [["name", "部署名"], ["description", "説明"], ["manager_id", "責任者ID"]] },
  employees: { label: "社員", fields: [["name", "氏名"], ["email", "メール", "email"], ["department_id", "部署ID"], ["role", "役職"], ["hired_on", "入社日", "date"], ["employment_status", "雇用状態"], ["account_status", "アカウント状態"]] },
  customers: { label: "顧客", fields: [["company_name", "会社名"], ["contact_name", "担当者"], ["email", "メール", "email"], ["phone", "電話"], ["location", "所在地"], ["status", "状態"], ["notes", "備考"]] },
  contracts: { label: "契約", fields: [["customer_id", "顧客ID"], ["name", "契約名"], ["description", "内容"], ["amount", "金額", "number"], ["start_date", "開始日", "date"], ["end_date", "終了日", "date"], ["status", "状態"]] },
  invoices: { label: "請求", fields: [["customer_id", "顧客ID"], ["contract_id", "契約ID"], ["invoice_number", "請求番号"], ["amount", "金額", "number"], ["issue_date", "発行日", "date"], ["due_date", "支払期限", "date"], ["status", "状態"]] },
  assets: { label: "IT資産", fields: [["name", "資産名"], ["kind", "種別"], ["department_id", "部署ID"], ["ip_address", "IPアドレス"], ["environment", "OS・環境"], ["status", "状態"]] },
  services: { label: "サービス", fields: [["name", "サービス名"], ["description", "説明"], ["kind", "種別"], ["asset_id", "資産ID"], ["simulation_service_id", "ゲーム連携サービスID（任意）"], ["status", "状態"], ["availability", "可用性", "number"]] },
  incidents: { label: "インシデント", fields: [["title", "タイトル"], ["description", "説明"], ["service_id", "サービスID"], ["severity", "重要度"], ["assignee_id", "担当者ID"]] },
};
type Row = Record<string, unknown>;

export default function CompanyHome() {
  const { roomId = "" } = useParams();
  const token = useMemo(() => loadPlayerToken(roomId), [roomId]);
  const [section, setSection] = useState<(typeof sections)[number]["id"]>("dashboard");
  const [items, setItems] = useState<Row[]>([]), [summary, setSummary] = useState<Row | null>(null);
  const [query, setQuery] = useState(""), [editing, setEditing] = useState<Row | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [company, setCompany] = useState<Row>({ name: "", industry: "", location: "", email: "", founded_on: "", description: "" });
  const resource = section in definitions ? section as BusinessResource : null;
  const refresh = async () => {
    if (!token) { setError("Roomへの参加情報がありません。"); return; }
    setError("");
    try {
      if (section === "dashboard") setSummary(await businessApi<Row>(roomId, token, "dashboard"));
      else if (section === "company") { const result = await businessApi<{ company: Row | null }>(roomId, token, "company"); setCompany(result.company ?? company); }
      else if (section === "audit") { const result = await businessApi<{ items: Row[] }>(roomId, token, "audit"); setItems(result.items); }
      else if (resource) { const result = await businessApi<{ items: Row[] }>(roomId, token, resource, { query: { q: query } }); setItems(result.items); }
    } catch (e) { setError(e instanceof Error ? e.message : "取得に失敗しました"); }
  };
  useEffect(() => { void refresh(); }, [section, roomId, token]);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!token) return; setBusy(true); setError("");
    try {
      const data = new FormData(event.currentTarget), body: Row = {};
      if (section === "company") { for (const key of Object.keys(company)) body[key] = data.get(key); await businessApi(roomId, token, "company", { method: "PUT", body }); }
      else if (resource) {
        for (const [key] of definitions[resource].fields) body[key] = data.get(key);
        await businessApi(roomId, token, resource, { method: editing?.id ? "PUT" : "POST", id: editing?.id as string | undefined, body });
      }
      setEditing(null); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "保存に失敗しました"); } finally { setBusy(false); }
  };
  const operate = async (row: Row, action: string, method = "POST", body: Row = {}) => {
    if (!token || !resource) return;
    if (!window.confirm("この操作を実行しますか？")) return;
    try { await businessApi(roomId, token, resource, { method, id: String(row.id), action, body }); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : "更新に失敗しました"); }
  };
  const fieldForm = (fields: [string, string, string?][], values: Row) => fields.map(([key, label, type]) => <label key={key}>{label}<input name={key} type={type ?? "text"} defaultValue={String(values[key] ?? "")} required={["name", "email", "company_name", "customer_id", "invoice_number", "amount", "issue_date", "due_date", "kind", "title", "start_date"].includes(key)} /></label>);
  return <main className="company-dashboard"><header className="company-header"><div><p className="company-eyebrow">NORTHSTAR SOLUTIONS / ROOM {roomId}</p><h1>社内管理システム</h1></div><div className="company-header-actions"><a href={`/room/${encodeURIComponent(roomId)}/company`}>企業インフラ監視</a><a href={`/room/${encodeURIComponent(roomId)}`}>ゲームに戻る</a></div></header>
    <div className="company-admin-layout"><nav className="company-admin-nav" aria-label="管理メニュー">{sections.map((item) => <button key={item.id} className={section === item.id ? "selected" : ""} onClick={() => { setSection(item.id); setEditing(null); }}>{item.title}</button>)}</nav><section className="company-network company-admin-content"><h2>{sections.find((x) => x.id === section)?.title}</h2>{error && <p className="company-error" role="alert">{error}</p>}
      {section === "dashboard" && <div className="company-summary">{Object.entries((summary?.counts as Row) ?? {}).map(([key, value]) => <article key={key}><span>{sections.find((x) => x.id === key)?.title ?? key}</span><strong>{String(value)}</strong></article>)}<article><span>有効な契約</span><strong>{String(summary?.activeContracts ?? 0)}</strong></article><article><span>未払い請求</span><strong>{String(summary?.unpaidInvoices ?? 0)}</strong></article><article><span>未解決インシデント</span><strong>{String(summary?.unresolvedIncidents ?? 0)}</strong></article></div>}
      {(resource || section === "company") && <><div className="company-admin-toolbar">{resource && <input aria-label="検索" placeholder="キーワード検索" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void refresh(); }} />}<button onClick={() => setEditing({})}>追加</button></div>
        {editing && <form className="company-admin-form" onSubmit={(e) => void save(e)}>{section === "company" ? fieldForm([["name","会社名"],["industry","業種"],["location","所在地"],["email","代表メール","email"],["founded_on","設立日","date"],["description","会社説明"]], company) : resource && fieldForm(definitions[resource].fields, editing)}<div><button disabled={busy}>{busy ? "保存中…" : "保存"}</button><button type="button" onClick={() => setEditing(null)}>キャンセル</button></div></form>}
        {resource && <div className="company-admin-list">{items.length === 0 && <p>まだ登録されていません</p>}{items.map((row) => <article key={String(row.id)}><div><strong>{String(row.name ?? row.company_name ?? row.title ?? row.invoice_number ?? row.id)}</strong><small>{Object.entries(row).filter(([k]) => !["room_id","id","created_at","updated_at","description","notes"].includes(k)).slice(0,5).map(([k,v]) => `${k}: ${String(v ?? "—")}`).join(" · ")}</small></div><button onClick={() => setEditing(row)}>編集</button>{resource === "departments" && <button onClick={() => void operate(row,"","DELETE")}>削除</button>}{resource === "employees" && <button onClick={() => void operate(row,"retire")}>退職</button>}{resource === "customers" && <button onClick={() => void operate(row,"deactivate")}>無効化</button>}{resource === "contracts" && <button onClick={() => void operate(row,"cancel")}>解約</button>}{resource === "invoices" && row.status !== "PAID" && <button onClick={() => void operate(row,"pay")}>支払済み</button>}{resource === "assets" && <button onClick={() => void operate(row,"disable")}>無効化</button>}{resource === "services" && <button onClick={() => void operate(row,"status", "POST", { status: row.status === "MAINTENANCE" ? "OPERATIONAL" : "MAINTENANCE" })}>{row.status === "MAINTENANCE" ? "メンテナンス終了" : "メンテナンス開始"}</button>}{resource === "incidents" && <><button onClick={() => void operate(row,"status","POST",{status:"INVESTIGATING"})}>調査開始</button><button onClick={() => void operate(row,"status","POST",{status:"MITIGATED"})}>影響軽減</button><button onClick={() => void operate(row,"status","POST",{status:"RESOLVED"})}>解決</button></>}</article>)}</div>}
      </>}
      {section === "audit" && <div className="company-admin-list">{items.length === 0 ? <p>まだ登録されていません</p> : items.map((row) => <article key={String(row.id)}><strong>{String(row.action)}</strong><span>{String(row.entity_type)} / {String(row.entity_id)}</span><small>{String(row.occurred_at)} · {String(row.actor)}</small></article>)}</div>}
    </section></div></main>;
}
