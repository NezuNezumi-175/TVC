import type { CompanyService } from "../../../../shared/company-state"

export const peopleSystems: CompanyService[] = [
  { id: "hrm", code: "SYS-HRM", name: "人事管理システム", purpose: "社員・勤怠・人事情報の管理", nodeId: "hrm", ownerDepartmentId: "hr-general", importance: "MEDIUM", status: "ONLINE" },
]
