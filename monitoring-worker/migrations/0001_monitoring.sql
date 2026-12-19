CREATE TABLE IF NOT EXISTS company_event_history (
  room_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  log_level TEXT NOT NULL DEFAULT 'INFO',
  log_message TEXT NOT NULL DEFAULT '',
  occurred_at INTEGER NOT NULL,
  processing_duration_ms REAL NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  PRIMARY KEY (room_id, event_id),
  UNIQUE (room_id, match_id, sequence)
);

CREATE INDEX IF NOT EXISTS idx_company_events_room_time
  ON company_event_history(room_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_company_events_room_type_time
  ON company_event_history(room_id, event_type, occurred_at DESC);

CREATE TABLE IF NOT EXISTS company_monitoring_state (
  room_id TEXT PRIMARY KEY,
  match_id TEXT,
  updated_at INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS company_departments (
  room_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (room_id, department_id)
);

CREATE TABLE IF NOT EXISTS company_users (
  room_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  department_id TEXT NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (room_id, user_id),
  FOREIGN KEY (room_id, department_id) REFERENCES company_departments(room_id, department_id)
);

CREATE TABLE IF NOT EXISTS company_accounts (
  room_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (room_id, account_id),
  UNIQUE (room_id, username),
  FOREIGN KEY (room_id, user_id) REFERENCES company_users(room_id, user_id)
);

CREATE TABLE IF NOT EXISTS company_customers (
  room_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  tier TEXT NOT NULL,
  PRIMARY KEY (room_id, customer_id)
);

CREATE TABLE IF NOT EXISTS company_orders (
  room_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  status TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  PRIMARY KEY (room_id, order_id),
  FOREIGN KEY (room_id, customer_id) REFERENCES company_customers(room_id, customer_id)
);

CREATE TABLE IF NOT EXISTS company_documents (
  room_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  title TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  classification TEXT NOT NULL,
  PRIMARY KEY (room_id, document_id),
  FOREIGN KEY (room_id, owner_user_id) REFERENCES company_users(room_id, user_id)
);

CREATE TABLE IF NOT EXISTS company_incidents (
  room_id TEXT NOT NULL,
  incident_id TEXT NOT NULL,
  match_id TEXT,
  node_id TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  PRIMARY KEY (room_id, incident_id)
);

CREATE TABLE IF NOT EXISTS company_security_events (
  room_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, event_id)
);

CREATE TABLE IF NOT EXISTS company_services (
  room_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  name TEXT NOT NULL,
  node_id TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (room_id, service_id)
);

CREATE TABLE IF NOT EXISTS company_network_nodes (
  room_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  node_type TEXT NOT NULL,
  status TEXT NOT NULL,
  health_score REAL NOT NULL,
  simulated_load REAL NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, node_id)
);

CREATE TABLE IF NOT EXISTS company_connections (
  room_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  source_node_id TEXT NOT NULL,
  target_node_id TEXT NOT NULL,
  status TEXT NOT NULL,
  simulated_latency REAL NOT NULL,
  simulated_traffic REAL NOT NULL,
  PRIMARY KEY (room_id, connection_id)
);
