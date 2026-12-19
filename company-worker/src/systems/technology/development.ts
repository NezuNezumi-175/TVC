import type { CompanyService } from "../../../../shared/company-state"

export const developmentSystems: CompanyService[] = [
  { id: "dev-portal", code: "SYS-DEV", name: "開発ポータル", purpose: "開発案件・CI運用", nodeId: "dev", ownerDepartmentId: "development", importance: "MEDIUM", status: "ONLINE" },
  { id: "repository", code: "SYS-GIT", name: "ソースコード管理", purpose: "ソースコードとレビューの管理", nodeId: "dev", ownerDepartmentId: "development", importance: "HIGH", status: "ONLINE" },
]
