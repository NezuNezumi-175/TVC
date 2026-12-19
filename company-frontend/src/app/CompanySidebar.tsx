import { sectionItems, type AdminSection } from "../features/business-resources/config";
export function CompanySidebar({ section, onNavigate, permissions, isOwner }: { section: AdminSection; onNavigate: (section: AdminSection) => void; permissions: string[]; isOwner: boolean }) {
  const allowed = sectionItems.filter((item) => item.id === "staff" ? isOwner : permissions.includes(item.id));
  const groups = [...new Set(allowed.map((item) => item.group))];
  return <aside className="company-sidebar"><div className="sidebar-label">MENU</div>{groups.map((group) => <div className="nav-group" key={group}><p>{group}</p>{allowed.filter((item) => item.group === group).map((item) => <button key={item.id} className={section === item.id ? "selected" : ""} onClick={() => onNavigate(item.id)}><span className="nav-icon">{item.icon}</span>{item.title}{section === item.id && <i />}</button>)}</div>)}<div className="sidebar-help"><span>✦</span><b>業務をスムーズに</b><small>権限に応じた情報を表示しています</small></div></aside>;
}
