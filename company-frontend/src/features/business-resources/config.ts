import type { BusinessResource } from "../../shared/api/company-api";
export type AdminSection = BusinessResource | "dashboard" | "company" | "audit" | "staff";
export type Row = Record<string, unknown>;
export type Field = [string, string, string?];
export const sectionItems: { id: AdminSection; title: string; icon: string; group: string }[] = [
  { id: "dashboard", title: "ダッシュボード", icon: "▦", group: "OVERVIEW" },
  { id: "company", title: "会社情報", icon: "⌂", group: "ORGANIZATION" },
  { id: "departments", title: "部署", icon: "▤", group: "ORGANIZATION" },
  { id: "employees", title: "社員", icon: "♙", group: "ORGANIZATION" },
  { id: "customers", title: "顧客", icon: "◎", group: "BUSINESS" },
  { id: "contracts", title: "契約", icon: "▧", group: "BUSINESS" },
  { id: "invoices", title: "請求", icon: "＄", group: "BUSINESS" },
  { id: "assets", title: "IT資産", icon: "▣", group: "OPERATIONS" },
  { id: "services", title: "サービス", icon: "◉", group: "OPERATIONS" },
  { id: "incidents", title: "インシデント", icon: "⚑", group: "OPERATIONS" },
  { id: "audit", title: "監査ログ", icon: "≡", group: "OPERATIONS" },
  { id: "staff", title: "アカウント管理", icon: "♧", group: "SETTINGS" },
];
export const resourceDefinitions: Record<BusinessResource, { label: string; fields: Field[] }> = {
  departments: { label: "部署", fields: [["name", "部署名"], ["description", "説明"], ["manager_id", "責任者ID"]] },
  employees: { label: "社員", fields: [["name", "氏名"], ["email", "メール", "email"], ["department_id", "部署ID"], ["role", "役職"], ["hired_on", "入社日", "date"], ["employment_status", "雇用状態"], ["account_status", "アカウント状態"]] },
  customers: { label: "顧客", fields: [["company_name", "会社名"], ["contact_name", "担当者"], ["email", "メール", "email"], ["phone", "電話"], ["location", "所在地"], ["status", "状態"], ["notes", "備考"]] },
  contracts: { label: "契約", fields: [["customer_id", "顧客ID"], ["name", "契約名"], ["description", "内容"], ["amount", "金額", "number"], ["start_date", "開始日", "date"], ["end_date", "終了日", "date"], ["status", "状態"]] },
  invoices: { label: "請求", fields: [["customer_id", "顧客ID"], ["contract_id", "契約ID"], ["invoice_number", "請求番号"], ["amount", "金額", "number"], ["issue_date", "発行日", "date"], ["due_date", "支払期限", "date"], ["status", "状態"]] },
  assets: { label: "IT資産", fields: [["name", "資産名"], ["kind", "種別"], ["department_id", "部署ID"], ["ip_address", "IPアドレス"], ["environment", "OS・環境"], ["status", "状態"]] },
  services: { label: "サービス", fields: [["name", "サービス名"], ["description", "説明"], ["kind", "種別"], ["asset_id", "資産ID"], ["simulation_service_id", "ゲーム連携サービスID（任意）"], ["status", "状態"], ["availability", "可用性", "number"]] },
  incidents: { label: "インシデント", fields: [["title", "タイトル"], ["description", "説明"], ["service_id", "サービスID"], ["severity", "重要度"], ["assignee_id", "担当者ID"]] },
};
export const companyFields: Field[] = [["name", "会社名"], ["industry", "業種"], ["location", "所在地"], ["email", "代表メール", "email"], ["founded_on", "設立日", "date"], ["description", "会社説明"]];
