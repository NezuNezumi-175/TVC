import type { GameEvent } from "../../shared/company-events"
import type { CompanyState } from "../../shared/company-state"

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
    if (event.type === "MATCH_STARTED") await seedCompanyData(env.DB, roomId)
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
  const [users, orders, documents, history] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_users WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_orders WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_documents WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM company_event_history WHERE room_id = ?").bind(roomId).first<{ count: number }>(),
  ])
  const responseTimeMs = Date.now() - started
  writeMetric(env.METRICS, { blobs: [roomId, "monitoring_summary", "runtime"], doubles: [responseTimeMs, 1], indexes: [roomId] })
  return Response.json({
    database: { users: users?.count ?? 0, orders: orders?.count ?? 0, documents: documents?.count ?? 0, eventHistory: history?.count ?? 0 },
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

async function seedCompanyData(db: D1Database, roomId: string) {
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO company_departments (room_id, department_id, name) VALUES (?, ?, ?)").bind(roomId, "engineering", "開発部"),
    db.prepare("INSERT OR IGNORE INTO company_departments (room_id, department_id, name) VALUES (?, ?, ?)").bind(roomId, "operations", "運用部"),
    db.prepare("INSERT OR IGNORE INTO company_users (room_id, user_id, display_name, department_id, role) VALUES (?, ?, ?, ?, ?)").bind(roomId, "user-001", "佐藤 美香（架空）", "engineering", "developer"),
    db.prepare("INSERT OR IGNORE INTO company_users (room_id, user_id, display_name, department_id, role) VALUES (?, ?, ?, ?, ?)").bind(roomId, "user-002", "高橋 蓮（架空）", "operations", "operator"),
    db.prepare("INSERT OR IGNORE INTO company_accounts (room_id, account_id, user_id, username, status) VALUES (?, ?, ?, ?, ?)").bind(roomId, "account-001", "user-001", "mika.sato", "active"),
    db.prepare("INSERT OR IGNORE INTO company_accounts (room_id, account_id, user_id, username, status) VALUES (?, ?, ?, ?, ?)").bind(roomId, "account-002", "user-002", "ren.takahashi", "active"),
    db.prepare("INSERT OR IGNORE INTO company_customers (room_id, customer_id, display_name, tier) VALUES (?, ?, ?, ?)").bind(roomId, "customer-001", "サンプル顧客 A（架空）", "standard"),
    db.prepare("INSERT OR IGNORE INTO company_orders (room_id, order_id, customer_id, status, total_cents) VALUES (?, ?, ?, ?, ?)").bind(roomId, "order-001", "customer-001", "processing", 12800),
    db.prepare("INSERT OR IGNORE INTO company_documents (room_id, document_id, title, owner_user_id, classification) VALUES (?, ?, ?, ?, ?)").bind(roomId, "document-001", "サンプル運用手順書", "user-002", "internal"),
    db.prepare("INSERT OR IGNORE INTO company_services (room_id, service_id, name, node_id, status) VALUES (?, ?, ?, ?, ?)").bind(roomId, "service-web", "Corporate Web", "web", "online"),
    db.prepare("INSERT OR IGNORE INTO company_services (room_id, service_id, name, node_id, status) VALUES (?, ?, ?, ?, ?)").bind(roomId, "service-api", "Corporate API", "api", "online"),
    db.prepare("INSERT OR IGNORE INTO company_services (room_id, service_id, name, node_id, status) VALUES (?, ?, ?, ?, ?)").bind(roomId, "service-db", "Company Database", "database", "online"),
  ])
}

async function persistCompanyState(db: D1Database, state: CompanyState) {
  const statements = [
    ...state.nodes.map((node) => db.prepare("INSERT INTO company_network_nodes (room_id, node_id, node_type, status, health_score, simulated_load, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(room_id, node_id) DO UPDATE SET status=excluded.status, health_score=excluded.health_score, simulated_load=excluded.simulated_load, updated_at=excluded.updated_at")
      .bind(state.roomId, node.id, node.type, node.status, node.healthScore, node.simulatedLoad, node.lastUpdated)),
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
