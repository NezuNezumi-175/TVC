ALTER TABLE company_departments ADD COLUMN importance TEXT NOT NULL DEFAULT 'MEDIUM';
ALTER TABLE company_departments ADD COLUMN description TEXT NOT NULL DEFAULT '';

ALTER TABLE company_users ADD COLUMN office TEXT NOT NULL DEFAULT '東京本社';
ALTER TABLE company_accounts ADD COLUMN access_level TEXT NOT NULL DEFAULT 'USER';
ALTER TABLE company_accounts ADD COLUMN mfa_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE company_accounts ADD COLUMN last_login_at INTEGER;

ALTER TABLE company_services ADD COLUMN service_code TEXT NOT NULL DEFAULT '';
ALTER TABLE company_services ADD COLUMN purpose TEXT NOT NULL DEFAULT '';
ALTER TABLE company_services ADD COLUMN owner_department_id TEXT NOT NULL DEFAULT '';
ALTER TABLE company_services ADD COLUMN importance TEXT NOT NULL DEFAULT 'MEDIUM';

ALTER TABLE company_network_nodes ADD COLUMN zone TEXT NOT NULL DEFAULT 'internal';
ALTER TABLE company_network_nodes ADD COLUMN importance TEXT NOT NULL DEFAULT 'MEDIUM';

CREATE TABLE IF NOT EXISTS company_profile (
  room_id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  industry TEXT NOT NULL,
  employee_count INTEGER NOT NULL,
  offices_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS company_employee_system_access (
  room_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  access_level TEXT NOT NULL,
  PRIMARY KEY (room_id, user_id, service_id),
  FOREIGN KEY (room_id, user_id) REFERENCES company_users(room_id, user_id),
  FOREIGN KEY (room_id, service_id) REFERENCES company_services(room_id, service_id)
);

CREATE TABLE IF NOT EXISTS company_contracts (
  room_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (room_id, contract_id),
  FOREIGN KEY (room_id, customer_id) REFERENCES company_customers(room_id, customer_id)
);

CREATE TABLE IF NOT EXISTS company_projects (
  room_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  owner_department_id TEXT NOT NULL,
  status TEXT NOT NULL,
  classification TEXT NOT NULL,
  PRIMARY KEY (room_id, project_id)
);

CREATE TABLE IF NOT EXISTS company_access_policies (
  room_id TEXT NOT NULL,
  policy_id TEXT NOT NULL,
  name TEXT NOT NULL,
  scope TEXT NOT NULL,
  rule_text TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (room_id, policy_id)
);

CREATE TABLE IF NOT EXISTS company_monitoring_rules (
  room_id TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  name TEXT NOT NULL,
  target_id TEXT NOT NULL,
  condition_text TEXT NOT NULL,
  severity TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (room_id, rule_id)
);
