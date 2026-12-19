import type { CompanyService } from "../../../../shared/company-state"

export const platformSystems: CompanyService[] = [
  { id: "identity", code: "SYS-ID", name: "Identity Provider", purpose: "認証・アカウント管理", nodeId: "auth", ownerDepartmentId: "it-security", importance: "CRITICAL", status: "ONLINE" },
  { id: "file-server", code: "SYS-FILE", name: "ファイルサーバー", purpose: "社内文書共有", nodeId: "file", ownerDepartmentId: "hr-general", importance: "HIGH", status: "ONLINE" },
  { id: "backup-system", code: "SYS-BACKUP", name: "バックアップシステム", purpose: "データ保護・復旧", nodeId: "backup", ownerDepartmentId: "it-security", importance: "CRITICAL", status: "ONLINE" },
  { id: "monitoring-system", code: "SYS-MON", name: "監視システム", purpose: "稼働状況・イベント監視", nodeId: "monitoring", ownerDepartmentId: "it-security", importance: "HIGH", status: "ONLINE" },
]
