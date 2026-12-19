import type { CompanyService } from "../../../../shared/company-state"

export const financeSystems: CompanyService[] = [
  { id: "erp", code: "SYS-ERP", name: "ERP", purpose: "販売・在庫・社内業務の統合管理", nodeId: "erp", ownerDepartmentId: "finance", importance: "HIGH", status: "ONLINE" },
  { id: "accounting", code: "SYS-ACC", name: "会計システム", purpose: "請求・経費・会計処理", nodeId: "erp", ownerDepartmentId: "finance", importance: "HIGH", status: "ONLINE" },
]
