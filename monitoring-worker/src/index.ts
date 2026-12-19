import type { GameEvent } from "../../shared/company-events"
import type { CompanyState } from "../../shared/company-state"
import type { CompanyService } from "../../shared/company-state"

interface Env {
  DB: D1Database
  METRICS: AnalyticsEngineDataset
  ARCHIVE: R2Bucket
  INTERNAL_TOKEN: string
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const match = url.pathname.match(/^\/internal\/rooms\/([A-Z0-9]{6})\/(events|summary|logs|incidents)$/i)
    if (!match) return Response.json({ error: "Not found" }, { status: 404 })
    if (!env.INTERNAL_TOKEN || request.headers.get("X-Monitoring-Internal-Token") !== env.INTERNAL_TOKEN) {
      return Response.json({ error: "Unauthorized" }, { status: 401 })
    }
    const roomId = match[1].toUpperCase()
    const operation = match[2]
    if (operation === "events" && request.method === "POST") return receiveEvent(request, env, roomId)
    if (request.method !== "GET") return Response.json({ error: "Method not allowed" }, { status: 405 })
    if (operation === "summary") return getSummary(env, roomId)
    if (operation === "logs") return getLogs(env, url, roomId)
    return getIncidents(env, url, roomId)
  },
}

async function receiveEvent(request: Request, env: Env, roomId: string): Promise<Response> {
  const started = Date.now()
  const body = await request.json<unknown>()
  if (!isMonitoringEnvelope(body) || body.event.roomId !== roomId || body.state.roomId !== roomId) {
    return Response.json({ error: "Invalid monitoring event" }, { status: 400 })
  }
  const { event, state } = body
  if (event.sequence > state.lastSequence) {
    return Response.json({ error: "Company state does not include this event" }, { status: 409 })
  }
  try {
    if (event.type === "MATCH_STARTED") await seedCompanyData(env.DB, roomId, state.services ?? [])
    const log = state.logs.find((entry) => entry.eventId === event.eventId)
    const processingDuration = Date.now() - started
    await env.DB.prepare("INSERT OR IGNORE INTO company_event_history (room_id, event_id, match_id, sequence, event_type, log_level, log_message, occurred_at, processing_duration_ms, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(roomId, event.eventId, event.matchId, event.sequence, event.type, log?.level ?? "INFO", log?.message ?? "企業システム状態を更新しました。", event.timestamp, processingDuration, JSON.stringify(event.payload)).run()
    await persistCompanyState(env.DB, state)
    await env.DB.prepare("INSERT INTO company_monitoring_state (room_id, match_id, updated_at, snapshot_json) VALUES (?, ?, ?, ?) ON CONFLICT(room_id) DO UPDATE SET match_id=excluded.match_id, updated_at=excluded.updated_at, snapshot_json=excluded.snapshot_json")
      .bind(roomId, state.matchId, state.updatedAt, JSON.stringify(state)).run()
    const openIncidents = state.incidents.filter((incident) => incident.status === "OPEN").length
    writeMetric(env.METRICS, {
      blobs: [roomId, event.matchId, event.type, "simulation"],
      doubles: [event.sequence, event.payload.turn ?? 0, openIncidents, ...state.nodes.filter((node) => ["web", "api", "database"].includes(node.type)).map((node) => node.simulatedLoad)],
      indexes: [roomId],
    })
    writeMetric(env.METRICS, { blobs: [roomId, "monitoring_consumer", "runtime"], doubles: [processingDuration, 1], indexes: [roomId] })
    await env.ARCHIVE.put(`events/${roomId}/${event.matchId}/${event.eventId}.json`, JSON.stringify({ event, state }), {
      httpMetadata: { contentType: "application/json" },
    })
    return Response.json({ accepted: true })
  } catch (error) {
    console.error("monitoring.event.persist_failed", { eventId: event.eventId, roomId, error })
    return Response.json({ error: "Monitoring event persistence failed" }, { status: 503 })
  }
}

async function getSummary(env: Env, roomId: string): Promise<Response> {
  const started = Date.now()
  const [users, orders, documents, history, departments, systems, projects, profile] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_users WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_orders WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_documents WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_event_history WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_departments WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_services WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_projects WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT company_name, industry, employee_count, offices_json FROM company_profile WHERE room_id = ?").bind(roomId).first<{ company_name: string; industry: string; employee_count: number; offices_json: string }>(),
  ])
  const responseTimeMs = Date.now() - started
  writeMetric(env.METRICS, { blobs: [roomId, "monitoring_summary", "runtime"], doubles: [responseTimeMs, 1], indexes: [roomId] })
  return Response.json({
    profile: profile ? { name: profile.company_name, industry: profile.industry, employeeCount: profile.employee_count, offices: JSON.parse(profile.offices_json) as string[] } : null,
    database: { users: users?.count ?? 0, orders: orders?.count ?? 0, documents: documents?.count ?? 0, eventHistory: history?.count ?? 0, departments: departments?.count ?? 0, systems: systems?.count ?? 0, projects: projects?.count ?? 0 },
    runtime: { responseTimeMs, dataOrigin: "runtime" },
  })
}

async function getLogs(env: Env, url: URL, roomId: string): Promise<Response> {
  const started = Date.now()
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 50))
  const level = url.searchParams.get("level")
  const category = url.searchParams.get("category")
  const query = url.searchParams.get("q")?.trim().slice(0, 120)
  const clauses = ["room_id = ?"]
  const values: Array<string | number> = [roomId]
  if (["INFO", "WARN", "ERROR"].includes(level ?? "")) { clauses.push("log_level = ?"); values.push(level!) }
  if (category) { clauses.push("event_type = ?"); values.push(category.slice(0, 60)) }
  if (query) { clauses.push("(event_type LIKE ? OR log_message LIKE ? OR payload_json LIKE ?)"); values.push(`%${query}%`, `%${query}%`, `%${query}%`) }
  const rows = await env.DB.prepare(`SELECT event_id, event_type, log_level, log_message, occurred_at, match_id FROM company_event_history WHERE ${clauses.join(" AND ")} ORDER BY occurred_at DESC LIMIT ?`)
    .bind(...values, limit).all<Record<string, unknown>>()
  const responseTimeMs = Date.now() - started
  writeMetric(env.METRICS, { blobs: [roomId, "monitoring_logs", "runtime"], doubles: [responseTimeMs, 1], indexes: [roomId] })
  return Response.json({ logs: rows.results.map((row) => ({ id: row.event_id, eventId: row.event_id, category: row.event_type, level: row.log_level, message: row.log_message, timestamp: row.occurred_at, matchId: row.match_id, dataOrigin: "simulation" })), runtime: { responseTimeMs, dataOrigin: "runtime" } })
}

async function getIncidents(env: Env, url: URL, roomId: string): Promise<Response> {
  const status = url.searchParams.get("status")
  const severity = url.searchParams.get("severity")
  const clauses = ["room_id = ?"]
  const values: Array<string | number> = [roomId]
  if (["OPEN", "RESOLVED", "INVESTIGATING", "MITIGATED"].includes(status ?? "")) { clauses.push("status = ?"); values.push(status!) }
  if (["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(severity ?? "")) { clauses.push("severity = ?"); values.push(severity!) }
  const rows = await env.DB.prepare(`SELECT incident_id, match_id, node_id, severity, status, title, created_at, resolved_at FROM company_incidents WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT 100`)
    .bind(...values).all<Record<string, unknown>>()
  return Response.json({ incidents: rows.results })
}

async function seedCompanyData(db: D1Database, roomId: string, systems: CompanyService[]) {
  const departments = [
    ["management", "経営企画部", "HIGH", "経営計画と全社方針"], ["hr-general", "人事・総務部", "MEDIUM", "採用・人事・勤怠・社内文書"],
    ["finance", "経理部", "HIGH", "会計・請求・予算"],
    ["development", "開発部", "HIGH", "製品開発とソフトウェア運用"], ["sales", "営業部", "MEDIUM", "顧客開拓と契約管理"],
    ["support", "カスタマーサポート部", "HIGH", "顧客問い合わせとサポート"], ["it-security", "IT・セキュリティ部", "CRITICAL", "社内IT基盤とセキュリティ"],
  ] as const
  const people = [
    ["佐藤 美香", "management"], ["高橋 蓮", "management"], ["田中 葵", "hr-general"], ["伊藤 悠真", "hr-general"],
    ["渡辺 結衣", "hr-general"], ["山本 颯太", "hr-general"], ["中村 凛", "finance"], ["小林 大和", "finance"],
    ["加藤 陽菜", "development"], ["吉田 湊", "development"], ["山田 彩花", "development"], ["佐々木 樹", "development"],
    ["山口 莉子", "sales"], ["松本 颯", "sales"], ["井上 結菜", "sales"], ["木村 陸", "sales"],
    ["林 心春", "support"], ["清水 大翔", "support"], ["斎藤 芽依", "support"], ["阿部 悠", "support"],
    ["森 七海", "it-security"], ["池田 蒼", "it-security"], ["橋本 花", "it-security"], ["山崎 蓮", "it-security"],
  ] as const
  const profile = db.prepare("INSERT INTO company_profile (room_id, company_name, industry, employee_count, offices_json) VALUES (?, ?, ?, ?, ?) ON CONFLICT(room_id) DO UPDATE SET company_name=excluded.company_name, industry=excluded.industry, employee_count=excluded.employee_count, offices_json=excluded.offices_json")
    .bind(roomId, "Northstar Solutions株式会社（架空）", "IT・ソフトウェア", 250, JSON.stringify(["東京本社", "大阪支社"]))
  const initializedPasswords = await db.prepare("SELECT COUNT(*) AS count FROM company_accounts WHERE room_id=? AND password_hash IS NOT NULL AND password_hash<>''").bind(roomId).first<{ count: number }>()
  const demoPasswordHashes = (initializedPasswords?.count ?? 0) < people.length ? await Promise.all(people.map((_, index) => {
    const number = String(index + 1).padStart(3, "0")
    return hashPassword(`Northstar-${number}!`)
  })) : people.map(() => "")
  const statements = [profile,
    ...departments.map(([id, name, importance, description]) => db.prepare("INSERT INTO company_departments (room_id, department_id, name, importance, description) VALUES (?, ?, ?, ?, ?) ON CONFLICT(room_id, department_id) DO UPDATE SET name=excluded.name, importance=excluded.importance, description=excluded.description").bind(roomId, id, name, importance, description)),
    ...systems.map((system) => db.prepare("INSERT INTO company_services (room_id, service_id, name, node_id, status, service_code, purpose, owner_department_id, importance) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(room_id, service_id) DO UPDATE SET name=excluded.name, node_id=excluded.node_id, service_code=excluded.service_code, purpose=excluded.purpose, owner_department_id=excluded.owner_department_id, importance=excluded.importance").bind(roomId, system.id, system.name, system.nodeId, system.status.toLowerCase(), system.code, system.purpose, system.ownerDepartmentId, system.importance)),
    ...people.flatMap(([name, department], index) => {
      const number = String(index + 1).padStart(3, "0")
      const userId = `user-${number}`
      const username = `employee${number}`
      const privileged = department === "it-security" || department === "management"
      const office = index % 4 === 0 ? "大阪支社" : "東京本社"
      return [
        db.prepare("INSERT INTO company_users (room_id, user_id, display_name, department_id, role, office) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(room_id, user_id) DO UPDATE SET display_name=excluded.display_name, department_id=excluded.department_id, role=excluded.role, office=excluded.office").bind(roomId, userId, `${name}（架空）`, department, department === "it-security" ? "security_operator" : department === "development" ? "developer" : "employee", office),
        db.prepare("INSERT INTO company_accounts (room_id, account_id, user_id, username, status, access_level, mfa_enabled, last_login_at, password_hash, mfa_demo_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(room_id, account_id) DO UPDATE SET user_id=excluded.user_id, username=excluded.username, status=excluded.status, access_level=excluded.access_level, mfa_enabled=excluded.mfa_enabled, last_login_at=excluded.last_login_at, password_hash=CASE WHEN company_accounts.password_hash IS NULL OR company_accounts.password_hash='' THEN excluded.password_hash ELSE company_accounts.password_hash END, mfa_demo_code=excluded.mfa_demo_code").bind(roomId, `account-${number}`, userId, username, "active", privileged ? "ADMIN" : "USER", privileged ? 1 : 0, Date.now() - (index % 9) * 24 * 60 * 60 * 1000, demoPasswordHashes[index], privileged ? "246810" : null),
      ]
    }),
    db.prepare("DELETE FROM company_departments WHERE room_id = ? AND department_id IN ('engineering', 'operations')").bind(roomId),
    db.prepare("DELETE FROM company_services WHERE room_id = ? AND service_id IN ('service-web', 'service-api', 'service-db')").bind(roomId),
    ...people.flatMap(([, department], index) => {
      const number = String(index + 1).padStart(3, "0")
      const allowed = department === "management" ? ["erp", "crm", "hrm"]
        : department === "hr-general" ? ["hrm", "file-server"]
          : department === "finance" ? ["erp", "accounting"]
            : department === "development" ? ["dev-portal", "repository", "file-server"]
              : department === "sales" ? ["crm", "customer-portal"]
                : department === "support" ? ["crm", "customer-portal", "support-desk"]
                  : ["identity", "backup-system", "monitoring-system", "file-server"]
      return allowed.map((serviceId) => db.prepare("INSERT OR IGNORE INTO company_employee_system_access (room_id, user_id, service_id, access_level) VALUES (?, ?, ?, ?)").bind(roomId, `user-${number}`, serviceId, department === "it-security" ? "ADMIN" : "USER"))
    }),
    ...[
      ["customer-001", "青空商事（架空）", "standard"], ["customer-002", "東都サービス（架空）", "premium"], ["customer-003", "みらい工業（架空）", "standard"],
    ].map(([id, name, tier]) => db.prepare("INSERT OR IGNORE INTO company_customers (room_id, customer_id, display_name, tier) VALUES (?, ?, ?, ?)").bind(roomId, id, name, tier)),
    db.prepare("INSERT OR IGNORE INTO company_orders (room_id, order_id, customer_id, status, total_cents) VALUES (?, ?, ?, ?, ?)").bind(roomId, "order-001", "customer-001", "processing", 12800),
    db.prepare("INSERT OR IGNORE INTO company_documents (room_id, document_id, title, owner_user_id, classification) VALUES (?, ?, ?, ?, ?)").bind(roomId, "document-001", "サンプル運用手順書（架空）", "user-002", "internal"),
    ...[
      ["contract-001", "customer-001", "保守サービス契約", "active"], ["contract-002", "customer-002", "システム導入契約", "active"],
    ].map(([id, customer, title, status]) => db.prepare("INSERT OR IGNORE INTO company_contracts (room_id, contract_id, customer_id, title, status) VALUES (?, ?, ?, ?, ?)").bind(roomId, id, customer, title, status)),
    ...[
      ["ticket-001", "customer-001", "ログイン後に画面が更新されない", "操作問い合わせ", "open", "medium"],
      ["ticket-002", "customer-002", "月次レポートの出力依頼", "帳票", "investigating", "low"],
      ["ticket-003", "customer-003", "データ連携の遅延", "障害", "open", "high"],
    ].map(([id, customer, title, category, status, priority]) => db.prepare("INSERT OR IGNORE INTO company_support_tickets (room_id, ticket_id, customer_id, title, category, status, priority, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(roomId, id, customer, title, category, status, priority, Date.now() - (Number(id.slice(-3)) * 60 * 60 * 1000))),
    ...[
      ["project-001", "顧客ポータル改善", "development", "active", "internal"], ["project-002", "社内認証基盤更新", "it-security", "planned", "confidential"], ["project-003", "サポート業務効率化", "support", "active", "internal"],
    ].map(([id, name, owner, status, classification]) => db.prepare("INSERT OR IGNORE INTO company_projects (room_id, project_id, name, owner_department_id, status, classification) VALUES (?, ?, ?, ?, ?, ?)").bind(roomId, id, name, owner, status, classification)),
    ...[
      ["policy-mfa-admin", "管理権限のMFA", "accounts", "管理者アカウントはMFAを必須とする"],
      ["policy-least-privilege", "最小権限", "accounts", "業務に必要なシステムのみ利用を許可する"],
      ["policy-backup-access", "バックアップ分離", "backup", "バックアップ操作はIT・セキュリティ部に限定する"],
    ].map(([id, name, scope, text]) => db.prepare("INSERT OR IGNORE INTO company_access_policies (room_id, policy_id, name, scope, rule_text) VALUES (?, ?, ?, ?, ?)").bind(roomId, id, name, scope, text)),
    ...[
      ["rule-critical", "重要システム停止監視", "database", "status = offline", "CRITICAL"],
      ["rule-high-load", "高負荷監視", "api", "simulated_load >= 75", "HIGH"],
      ["rule-backup", "バックアップ残数監視", "backup", "backup_count = 0", "HIGH"],
    ].map(([id, name, target, condition, severity]) => db.prepare("INSERT OR IGNORE INTO company_monitoring_rules (room_id, rule_id, name, target_id, condition_text, severity) VALUES (?, ?, ?, ?, ?, ?)").bind(roomId, id, name, target, condition, severity)),
  ]
  for (let offset = 0; offset < statements.length; offset += 50) await db.batch(statements.slice(offset, offset + 50))
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 120_000 }, key, 256)
  const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  return `pbkdf2_sha256$120000$${base64url(salt)}$${base64url(new Uint8Array(bits))}`
}

async function persistCompanyState(db: D1Database, state: CompanyState) {
  const statements = [
    ...state.nodes.map((node) => db.prepare("INSERT INTO company_network_nodes (room_id, node_id, node_type, status, health_score, simulated_load, updated_at, zone, importance) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(room_id, node_id) DO UPDATE SET status=excluded.status, health_score=excluded.health_score, simulated_load=excluded.simulated_load, updated_at=excluded.updated_at, zone=excluded.zone, importance=excluded.importance")
      .bind(state.roomId, node.id, node.type, node.status, node.healthScore, node.simulatedLoad, node.lastUpdated, node.zone, node.importance)),
    ...(state.services ?? []).map((service) => db.prepare("UPDATE company_services SET status = ? WHERE room_id = ? AND service_id = ?").bind(service.status.toLowerCase(), state.roomId, service.id)),
    ...state.connections.map((connection) => db.prepare("INSERT INTO company_connections (room_id, connection_id, source_node_id, target_node_id, status, simulated_latency, simulated_traffic) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(room_id, connection_id) DO UPDATE SET status=excluded.status, simulated_latency=excluded.simulated_latency, simulated_traffic=excluded.simulated_traffic")
      .bind(state.roomId, connection.id, connection.sourceNodeId, connection.targetNodeId, connection.status, connection.simulatedLatency, connection.simulatedTraffic)),
    ...state.incidents.map((incident) => db.prepare("INSERT INTO company_incidents (room_id, incident_id, match_id, node_id, severity, status, title, created_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(room_id, incident_id) DO UPDATE SET status=excluded.status, resolved_at=excluded.resolved_at")
      .bind(state.roomId, incident.id, state.matchId, incident.nodeId, incident.severity, incident.status, incident.title, incident.createdAt, incident.resolvedAt ?? null)),
  ]
  for (let offset = 0; offset < statements.length; offset += 50) await db.batch(statements.slice(offset, offset + 50))
}

function isMonitoringEnvelope(value: unknown): value is { event: GameEvent; state: CompanyState } {
  if (!value || typeof value !== "object") return false
  const body = value as { event?: GameEvent; state?: CompanyState }
  return !!body.event && !!body.state && typeof body.event.eventId === "string" &&
    Number.isSafeInteger(body.event.sequence) && Array.isArray(body.state.nodes) &&
    Array.isArray(body.state.processedEventIds) && Array.isArray(body.state.logs) &&
    Array.isArray(body.state.incidents)
}

function writeMetric(dataset: AnalyticsEngineDataset, point: Parameters<AnalyticsEngineDataset["writeDataPoint"]>[0]) {
  try { dataset.writeDataPoint(point) }
  catch (error) { console.error("monitoring.metrics.write_failed", error) }
}
