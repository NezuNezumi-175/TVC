import type { GameEvent } from "../../../../shared/company-events"
import { canAccess, type CompanyRole } from "../auth/service"

type Table = { table: string; fields: string[]; required: string[]; searchable: string[] }
const tables: Record<string, Table> = {
  departments: { table: "business_departments", fields: ["name", "description", "manager_id"], required: ["name"], searchable: ["name"] },
  employees: { table: "business_employees", fields: ["name", "email", "department_id", "role", "hired_on", "employment_status", "account_status"], required: ["name", "email"], searchable: ["name", "email", "role"] },
  customers: { table: "business_customers", fields: ["company_name", "contact_name", "email", "phone", "location", "status", "notes"], required: ["company_name"], searchable: ["company_name", "contact_name", "email"] },
  contracts: { table: "business_contracts", fields: ["customer_id", "name", "description", "amount", "start_date", "end_date", "status"], required: ["customer_id", "name", "start_date"], searchable: ["name", "status"] },
  invoices: { table: "business_invoices", fields: ["customer_id", "contract_id", "invoice_number", "amount", "issue_date", "due_date", "status", "paid_at"], required: ["customer_id", "invoice_number", "amount", "issue_date", "due_date"], searchable: ["invoice_number", "status"] },
  assets: { table: "business_assets", fields: ["name", "kind", "department_id", "ip_address", "environment", "status"], required: ["name", "kind"], searchable: ["name", "kind", "ip_address"] },
  services: { table: "business_services", fields: ["name", "description", "kind", "asset_id", "simulation_service_id", "status", "availability"], required: ["name"], searchable: ["name", "kind", "status"] },
  incidents: { table: "business_incidents", fields: ["title", "description", "source", "service_id", "game_event_id", "severity", "status", "occurred_at", "assignee_id", "resolved_at"], required: ["title"], searchable: ["title", "description", "status", "severity", "source"] },
}
const now = () => new Date().toISOString()
const id = () => crypto.randomUUID()

export async function handleBusiness(request: Request, db: D1Database, roomId: string, actor = "room-player", role?: CompanyRole): Promise<Response> {
  const url = new URL(request.url), bits = url.pathname.split("/").filter(Boolean), resource = bits[bits.indexOf("admin") + 1], itemId = bits[bits.indexOf("admin") + 2], action = bits[bits.indexOf("admin") + 3]
  if (resource === "dashboard" && request.method === "GET") {
    const names = ["employees", "departments", "customers", "contracts", "invoices", "assets", "services", "incidents"]
    const counts = await Promise.all(names.map(async (name) => ({ [name]: (await db.prepare(`SELECT COUNT(*) n FROM ${tables[name].table} WHERE room_id=?`).bind(roomId).first<{ n: number }>())?.n ?? 0 })))
    const unpaid = (await db.prepare("SELECT COUNT(*) n FROM business_invoices WHERE room_id=? AND status IN ('UNPAID','OVERDUE')").bind(roomId).first<{ n: number }>())?.n ?? 0
    const activeContracts = (await db.prepare("SELECT COUNT(*) n FROM business_contracts WHERE room_id=? AND status='ACTIVE'").bind(roomId).first<{ n: number }>())?.n ?? 0
    const unresolved = (await db.prepare("SELECT COUNT(*) n FROM business_incidents WHERE room_id=? AND status!='RESOLVED'").bind(roomId).first<{ n: number }>())?.n ?? 0
    const visibleCounts = Object.assign({}, ...counts) as Record<string, number>
    if (role) for (const name of names) if (!canAccess(role, name)) delete visibleCounts[name]
    return Response.json({ counts: visibleCounts, ...(role && !canAccess(role, "invoices") ? {} : { unpaidInvoices: unpaid }), ...(role && !canAccess(role, "contracts") ? {} : { activeContracts }), ...(role && !canAccess(role, "incidents") ? {} : { unresolvedIncidents: unresolved }), ...(role && !canAccess(role, "company") ? {} : { company: await db.prepare("SELECT * FROM business_companies WHERE room_id=?").bind(roomId).first() }) })
  }
  if (resource === "company") {
    if (request.method === "GET") return Response.json({ company: await db.prepare("SELECT * FROM business_companies WHERE room_id=?").bind(roomId).first() })
    if (request.method !== "PUT") return Response.json({ error: "Method not allowed" }, { status: 405 })
    const body = await request.json<Record<string, unknown>>(), allowed = ["name", "industry", "location", "email", "founded_on", "description"]
    if (typeof body.name !== "string" || !body.name.trim()) return Response.json({ error: "会社名は必須です" }, { status: 400 })
    const current = await db.prepare("SELECT room_id FROM business_companies WHERE room_id=?").bind(roomId).first()
    const timestamp = now(), vals = allowed.map((key) => String(body[key] ?? ""))
    const sql = current ? `UPDATE business_companies SET ${allowed.map((x) => `${x}=?`).join(",")},updated_at=? WHERE room_id=?` : `INSERT INTO business_companies (${allowed.join(",")},created_at,updated_at,room_id) VALUES (${allowed.map(() => "?").join(",")},?,?,?)`
    const args = current ? [...vals, timestamp, roomId] : [...vals, timestamp, timestamp, roomId]
    await audit(db, roomId, actor, current ? "COMPANY_UPDATED" : "COMPANY_CREATED", "company", roomId, body)
    await db.prepare(sql).bind(...args).run(); return Response.json({ ok: true })
  }
  if (resource === "audit" && request.method === "GET") {
    let sql = "SELECT * FROM business_audit_logs WHERE room_id=?", args: unknown[] = [roomId]
    for (const field of ["action", "entity_type", "source"] as const) { const value = url.searchParams.get(field); if (value) { sql += ` AND ${field}=?`; args.push(value) } }
    const from = url.searchParams.get("from"), to = url.searchParams.get("to")
    if (from) { sql += " AND occurred_at>=?"; args.push(from) }
    if (to) { sql += " AND occurred_at<=?"; args.push(to) }
    sql += " ORDER BY occurred_at DESC LIMIT 500"
    return Response.json({ items: (await db.prepare(sql).bind(...args).all()).results })
  }
  const config = tables[resource]
  if (!config) return Response.json({ error: "Not found" }, { status: 404 })
  if (request.method === "GET" && !itemId) {
    const q = (url.searchParams.get("q") ?? "").slice(0, 100), status = url.searchParams.get("status"), department = url.searchParams.get("department")
    let sql = `SELECT * FROM ${config.table} WHERE room_id=?`, args: unknown[] = [roomId]
    if (q) { sql += ` AND (${config.searchable.map((field) => `${field} LIKE ?`).join(" OR ")})`; args.push(...config.searchable.map(() => `%${q}%`)) }
    if (status && config.fields.includes("status")) { sql += " AND status=?"; args.push(status) }
    if (department && config.fields.includes("department_id")) { sql += " AND department_id=?"; args.push(department) }
    sql += " ORDER BY created_at DESC LIMIT 500"
    return Response.json({ items: (await db.prepare(sql).bind(...args).all()).results })
  }
  if (request.method === "GET" && itemId) {
    const item = await db.prepare(`SELECT * FROM ${config.table} WHERE room_id=? AND id=?`).bind(roomId, itemId).first()
    if (!item) return Response.json({ error: "Not found" }, { status: 404 })
    if (resource === "incidents" && action === "history") return Response.json({ item, history: (await db.prepare("SELECT * FROM business_incident_history WHERE room_id=? AND incident_id=? ORDER BY occurred_at").bind(roomId, itemId).all()).results })
    return Response.json({ item })
  }
  if (request.method === "POST" && !itemId) {
    const body = await request.json<Record<string, unknown>>(); for (const field of config.required) if (body[field] === undefined || body[field] === "") return Response.json({ error: `${field} is required` }, { status: 400 })
    const validationError = validate(resource, body)
    if (validationError) return Response.json({ error: validationError }, { status: 400 })
    if (resource === "contracts" && !await exists(db, "business_customers", roomId, String(body.customer_id))) return Response.json({ error: "Customer not found in this room" }, { status: 400 })
    if ((resource === "employees" || resource === "assets") && body.department_id && !await exists(db, "business_departments", roomId, String(body.department_id))) return Response.json({ error: "Department not found in this room" }, { status: 400 })
    if (resource === "invoices") {
      if (!await exists(db, "business_customers", roomId, String(body.customer_id))) return Response.json({ error: "Customer not found in this room" }, { status: 400 })
      if (body.contract_id) {
        const contract = await db.prepare("SELECT customer_id FROM business_contracts WHERE room_id=? AND id=?").bind(roomId, String(body.contract_id)).first<{ customer_id: string }>()
        if (!contract || contract.customer_id !== body.customer_id) return Response.json({ error: "Contract must belong to the selected customer in this room" }, { status: 400 })
      }
    }
    if (resource === "services" && body.asset_id && !await exists(db, "business_assets", roomId, String(body.asset_id))) return Response.json({ error: "Asset not found in this room" }, { status: 400 })
    if (resource === "incidents" && body.service_id && !await exists(db, "business_services", roomId, String(body.service_id))) return Response.json({ error: "Service not found in this room" }, { status: 400 })
    const timestamp = now(), recordId = id(), fields = [...config.fields], values = fields.map((field) => body[field] ?? defaultFor(field, resource))
    const columns = ["room_id", "id", ...fields, "created_at", "updated_at"], placeholders = columns.map(() => "?").join(",")
    try { await db.prepare(`INSERT INTO ${config.table} (${columns.join(",")}) VALUES (${placeholders})`).bind(roomId, recordId, ...values, timestamp, timestamp).run() }
    catch (e) { return Response.json({ error: e instanceof Error ? e.message : "Invalid record" }, { status: 400 }) }
    if (resource === "incidents") await db.prepare("INSERT INTO business_incident_history (room_id,id,incident_id,action,details,occurred_at) VALUES (?,?,?,?,?,?)").bind(roomId, id(), recordId, "CREATED", JSON.stringify({ status: "OPEN" }), timestamp).run()
    await audit(db, roomId, actor, `${resource.toUpperCase()}_CREATED`, resource, recordId, body); return Response.json({ id: recordId }, { status: 201 })
  }
  if (itemId && request.method === "PUT") {
    const body = await request.json<Record<string, unknown>>(), fields = config.fields.filter((field) => body[field] !== undefined)
    if (!fields.length) return Response.json({ error: "No editable fields" }, { status: 400 })
    const validationError = validate(resource, body)
    if (validationError) return Response.json({ error: validationError }, { status: 400 })
    if ((resource === "employees" || resource === "assets") && body.department_id && !await exists(db, "business_departments", roomId, String(body.department_id))) return Response.json({ error: "Department not found in this room" }, { status: 400 })
    if (resource === "invoices" && body.contract_id) {
      const existing = await db.prepare("SELECT customer_id FROM business_invoices WHERE room_id=? AND id=?").bind(roomId, itemId).first<{ customer_id: string }>()
      const contract = await db.prepare("SELECT customer_id FROM business_contracts WHERE room_id=? AND id=?").bind(roomId, String(body.contract_id)).first<{ customer_id: string }>()
      if (!existing || !contract || contract.customer_id !== String(body.customer_id ?? existing.customer_id)) return Response.json({ error: "Contract must belong to the selected customer in this room" }, { status: 400 })
    }
    if (resource === "contracts" && body.customer_id && !await exists(db, "business_customers", roomId, String(body.customer_id))) return Response.json({ error: "Customer not found in this room" }, { status: 400 })
    if (resource === "services" && body.asset_id && !await exists(db, "business_assets", roomId, String(body.asset_id))) return Response.json({ error: "Asset not found in this room" }, { status: 400 })
    if (resource === "incidents" && body.service_id && !await exists(db, "business_services", roomId, String(body.service_id))) return Response.json({ error: "Service not found in this room" }, { status: 400 })
    if (resource === "departments" && fields.includes("name") && await exists(db, "business_departments", roomId, itemId) === false) return Response.json({ error: "Not found" }, { status: 404 })
    const result = await db.prepare(`UPDATE ${config.table} SET ${fields.map((field) => `${field}=?`).join(",")},updated_at=? WHERE room_id=? AND id=?`).bind(...fields.map((f) => body[f]), now(), roomId, itemId).run()
    if (!result.meta.changes) return Response.json({ error: "Not found" }, { status: 404 })
    if (resource === "incidents" && body.status !== undefined) await db.prepare("INSERT INTO business_incident_history (room_id,id,incident_id,action,details,occurred_at) VALUES (?,?,?,?,?,?)").bind(roomId, id(), itemId, String(body.status), JSON.stringify(body), now()).run()
    await audit(db, roomId, actor, `${resource.toUpperCase()}_UPDATED`, resource, itemId, body); return Response.json({ ok: true })
  }
  if (itemId && (request.method === "DELETE" || action)) {
    if (resource === "departments" && await exists(db, "business_employees", roomId, itemId, "department_id")) return Response.json({ error: "社員が所属している部署は削除できません" }, { status: 409 })
    const body: Record<string, unknown> = request.method === "POST" ? await request.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({})) : {}
    const validationError = validate(resource, body)
    if (validationError) return Response.json({ error: validationError }, { status: 400 })
    let fields: string[] = [], values: unknown[] = []
    if (resource === "employees" && (action === "retire" || request.method === "DELETE")) { fields = ["employment_status", "account_status"]; values = ["RETIRED", "DISABLED"] }
    else if (resource === "customers" && action === "deactivate") { fields = ["status"]; values = ["INACTIVE"] }
    else if (resource === "contracts" && action === "cancel") { fields = ["status"]; values = ["CANCELLED"] }
    else if (resource === "invoices" && action === "pay") { fields = ["status", "paid_at"]; values = ["PAID", now()] }
    else if (resource === "assets" && action === "disable") { fields = ["status"]; values = ["DISABLED"] }
    else if (resource === "services" && action === "status") { fields = ["status"]; values = [body.status] }
    else if (resource === "incidents" && action === "status") { fields = ["status", "resolved_at"]; values = [body.status, body.status === "RESOLVED" ? now() : null] }
    else if (resource === "incidents" && action === "assign") { fields = ["assignee_id"]; values = [body.assignee_id] }
    else if (resource === "departments" && request.method === "DELETE") {
      const result = await db.prepare(`DELETE FROM ${config.table} WHERE room_id=? AND id=?`).bind(roomId, itemId).run(); if (!result.meta.changes) return Response.json({ error: "Not found" }, { status: 404 })
      await audit(db, roomId, actor, "DEPARTMENT_DELETED", resource, itemId, {}); return Response.json({ ok: true })
    } else return Response.json({ error: "Unsupported operation" }, { status: 400 })
    if (fields.some((f) => values[fields.indexOf(f)] === undefined)) return Response.json({ error: "Invalid state" }, { status: 400 })
    const result = await db.prepare(`UPDATE ${config.table} SET ${fields.map((f) => `${f}=?`).join(",")},updated_at=? WHERE room_id=? AND id=?`).bind(...values, now(), roomId, itemId).run()
    if (!result.meta.changes) return Response.json({ error: "Not found" }, { status: 404 })
    if (resource === "incidents" && fields.includes("status")) await db.prepare("INSERT INTO business_incident_history (room_id,id,incident_id,action,details,occurred_at) VALUES (?,?,?,?,?,?)").bind(roomId, id(), itemId, String(values[fields.indexOf("status")]), JSON.stringify(body), now()).run()
    await audit(db, roomId, actor, `${resource.toUpperCase()}_${String(action ?? "DELETED").toUpperCase()}`, resource, itemId, { ...body, fields: values }); return Response.json({ ok: true })
  }
  return Response.json({ error: "Method not allowed" }, { status: 405 })
}

async function exists(db: D1Database, table: string, roomId: string, value: string, key = "id") { return !!await db.prepare(`SELECT 1 FROM ${table} WHERE room_id=? AND ${key}=?`).bind(roomId, value).first() }
async function audit(db: D1Database, room: string, actor: string, action: string, type: string, entity: string, details: unknown) {
  await db.prepare("INSERT INTO business_audit_logs (room_id,id,actor,action,entity_type,entity_id,details,occurred_at,source) VALUES (?,?,?,?,?,?,?,?,?)").bind(room, id(), actor, action, type, entity, JSON.stringify(details), now(), "USER_ACTION").run()
}
function defaultFor(field: string, resource: string): unknown { if (field === "status") return resource === "incidents" ? "OPEN" : resource === "contracts" ? "DRAFT" : resource === "services" ? "OPERATIONAL" : resource === "invoices" ? "UNPAID" : "ACTIVE"; if (field === "source") return "MANUAL"; if (field === "occurred_at" || field === "start_date") return now(); if (field === "availability") return 100; if (field === "amount") return 0; if (field === "description" || field === "notes" || field === "email" || field === "phone" || field === "location" || field === "role" || field === "kind" || field === "environment" || field === "ip_address" || field === "contact_name" || field === "end_date" || field === "founded_on" || field === "hired_on") return ""; if (field === "employment_status") return "ACTIVE"; if (field === "account_status") return "ENABLED"; return null }
function validate(resource: string, body: Record<string, unknown>): string | null {
  const enums: Record<string, Record<string, string[]>> = {
    employees: { employment_status: ["ACTIVE", "ON_LEAVE", "RETIRED"], account_status: ["ENABLED", "DISABLED"] },
    customers: { status: ["ACTIVE", "INACTIVE"] }, contracts: { status: ["DRAFT", "ACTIVE", "EXPIRED", "CANCELLED"] },
    invoices: { status: ["UNPAID", "PAID", "OVERDUE", "CANCELLED"] },
    assets: { kind: ["SERVER", "DATABASE", "NETWORK", "WORKSTATION", "STORAGE", "OTHER"], status: ["ACTIVE", "MAINTENANCE", "DISABLED"] },
    services: { status: ["OPERATIONAL", "DEGRADED", "DOWN", "MAINTENANCE"] },
    incidents: { severity: ["LOW", "MEDIUM", "HIGH", "CRITICAL"], status: ["OPEN", "INVESTIGATING", "MITIGATED", "RESOLVED"], source: ["GAME_EVENT", "MANUAL", "SYSTEM_EVENT"] },
  }
  for (const [field, allowed] of Object.entries(enums[resource] ?? {})) if (body[field] !== undefined && !allowed.includes(String(body[field]))) return `Invalid ${field}`
  if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email))) return "Invalid email address"
  for (const field of ["amount", "availability"]) if (body[field] !== undefined && (!Number.isFinite(Number(body[field])) || Number(body[field]) < 0)) return `Invalid ${field}`
  if (body.availability !== undefined && Number(body.availability) > 100) return "availability must be at most 100"
  return null
}

export async function syncGameEventBusiness(db: D1Database, roomId: string, event: GameEvent, services: Array<{ id: string; status: string }>): Promise<void> {
  for (const service of services) {
    const mapped = await db.prepare("SELECT id,status FROM business_services WHERE room_id=? AND simulation_service_id=?").bind(roomId, service.id).first<{ id: string; status: string }>()
    if (!mapped) continue
    const status = service.status === "OFFLINE" ? "DOWN" : service.status === "DEGRADED" ? "DEGRADED" : "OPERATIONAL"
    if (mapped.status === status) continue
    const timestamp = now()
    await db.prepare("UPDATE business_services SET status=?,updated_at=? WHERE room_id=? AND id=? AND status!=?").bind(status, timestamp, roomId, mapped.id, status).run()
    if (status === "OPERATIONAL") {
      await db.prepare("UPDATE business_incidents SET status='RESOLVED',resolved_at=?,updated_at=? WHERE room_id=? AND service_id=? AND source='GAME_EVENT' AND status!='RESOLVED'").bind(timestamp, timestamp, roomId, mapped.id).run()
    } else {
      const incidentId = `${event.eventId}:${mapped.id}`
      await db.prepare("INSERT OR IGNORE INTO business_incidents (room_id,id,title,description,source,service_id,game_event_id,severity,status,occurred_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(roomId, incidentId, `${service.id} service ${status.toLowerCase()}`, `Game event ${event.eventId} changed the linked service status to ${status}.`, "GAME_EVENT", mapped.id, event.eventId, status === "DOWN" ? "HIGH" : "MEDIUM", "OPEN", timestamp, timestamp, timestamp).run()
    }
    const action = `SERVICE_STATUS_${status}`
    await db.prepare("INSERT INTO business_audit_logs (room_id,id,actor,action,entity_type,entity_id,details,occurred_at,source,event_id) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(roomId, `${event.eventId}:${mapped.id}`, "game-event-adapter", action, "services", mapped.id, JSON.stringify({ status, serviceId: service.id }), timestamp, "GAME_EVENT", event.eventId).run()
    if (status === "OPERATIONAL") await db.prepare("INSERT OR IGNORE INTO business_incident_history (room_id,id,incident_id,action,details,occurred_at) SELECT room_id, ? || ':' || id, id, 'RESOLVED', ?, ? FROM business_incidents WHERE room_id=? AND service_id=? AND source='GAME_EVENT' AND resolved_at=?").bind(`${event.eventId}:${mapped.id}`, JSON.stringify({ eventId: event.eventId }), timestamp, roomId, mapped.id, timestamp).run()
  }
}
