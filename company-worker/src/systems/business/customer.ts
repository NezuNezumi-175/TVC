import type { CompanyService } from "../../../../shared/company-state"

export const customerSystems: CompanyService[] = [
  { id: "crm", code: "SYS-CRM", name: "CRM", purpose: "顧客・営業案件の管理", nodeId: "crm", ownerDepartmentId: "sales", importance: "HIGH", status: "ONLINE" },
  { id: "customer-portal", code: "SYS-CUST", name: "顧客ポータル", purpose: "顧客向け情報提供", nodeId: "web", ownerDepartmentId: "support", importance: "HIGH", status: "ONLINE" },
  { id: "support-desk", code: "SYS-HELP", name: "サポートデスク", purpose: "問い合わせ・障害対応", nodeId: "crm", ownerDepartmentId: "support", importance: "MEDIUM", status: "ONLINE" },
]
