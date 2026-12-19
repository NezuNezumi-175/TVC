import type { CompanyObject } from "./durable-objects/company-object";

export interface CompanyObjectEnv {
  COMPANIES: DurableObjectNamespace<CompanyObject>;
}

export interface CompanyEnv extends CompanyObjectEnv {
  ASSETS: Fetcher;
  DB: D1Database;
  INTERNAL_TOKEN: string;
  MONITORING_INTERNAL_TOKEN: string;
  MONITORING: Fetcher;
  COMPANY_BOOTSTRAP_KEY?: string;
  COMPANY_DEMO_ACCOUNTS?: string;
}
