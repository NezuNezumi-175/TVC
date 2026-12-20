import { sectionItems, type AdminSection, type Row } from "../business-resources/config";
export function DashboardView({ summary, permissions, onNavigate }: { summary: Row | null; permissions: string[]; onNavigate: (section: AdminSection) => void }) {
  const counts = (summary?.counts as Row) ?? {};
  const cards = [
    { id: "employees", label: "社員", value: counts.employees ?? 0, icon: "♙", tone: "blue" },
    { id: "customers", label: "顧客", value: counts.customers ?? 0, icon: "◎", tone: "violet" },
    { id: "contracts", label: "有効な契約", value: summary?.activeContracts ?? 0, icon: "▧", tone: "green" },
    { id: "invoices", label: "未払い請求", value: summary?.unpaidInvoices ?? 0, icon: "＄", tone: "amber" },
  ].filter((card) => permissions.includes(card.id));
  const operationalKeys = ["assets", "services", "incidents"].filter((key) => permissions.includes(key));
  const operational = operationalKeys.reduce((sum, key) => sum + Number(counts[key] ?? 0), 0);
  return <div className="dashboard-view">
    <div className="welcome-card"><div><span>NTC WEST JAPAN · SECURITY OPERATIONS</span><h2>情報資産を、日々の判断で守る。</h2><p>TVCの脅威状況と組織の業務情報を確認し、防御体制を整えます。</p><button onClick={() => onNavigate("company")}>NTC西日本の会社情報 <b>→</b></button></div><div className="welcome-art"><div className="art-ring ring-one"/><div className="art-ring ring-two"/><div className="art-core">N</div><span className="art-dot dot-a"/><span className="art-dot dot-b"/><span className="art-dot dot-c"/></div></div>
    <div className="section-title"><div><span>OVERVIEW</span><h2>ビジネスサマリー</h2></div><small>最新の登録データ</small></div>
    <div className="company-summary">{cards.map((card) => <button className="metric-card" key={card.id} onClick={() => onNavigate(card.id as AdminSection)}><span className={`metric-icon ${card.tone}`}>{card.icon}</span><span className="metric-label">{card.label}</span><strong>{String(card.value)}</strong><small>登録データを見る <b>↗</b></small></button>)}</div>
    <div className="dashboard-bottom"><article className="quick-panel"><div className="panel-heading"><div><span>QUICK ACCESS</span><h3>よく使う項目</h3></div><span className="panel-symbol">✦</span></div><div className="quick-links">{["employees", "customers", "invoices", "incidents"].filter((id) => permissions.includes(id)).map((id) => { const item = sectionItems.find((entry) => entry.id === id)!; return <button key={id} onClick={() => onNavigate(item.id)}><span>{item.icon}</span><b>{item.title}</b><i>→</i></button>; })}</div></article>{operationalKeys.length > 0 && <article className="health-panel"><div className="panel-heading"><div><span>OPERATIONS</span><h3>運用状況</h3></div><span className="health-badge"><i/> 稼働中</span></div><p>アクセス可能な運用項目の管理状況</p><div className="health-total"><strong>{operational}</strong><span>管理対象</span></div><button onClick={() => onNavigate(operationalKeys[0] as AdminSection)}>運用項目を確認 <b>→</b></button></article>}</div>
    <div className="dashboard-note"><span>✧</span><div><b>TVC防衛プロトコルと社内業務を連携</b><small>アクセス権限に応じて必要な情報を確認・更新できます。</small></div><span className="note-end">NTC西日本 · TVC</span></div>
  </div>;
}
