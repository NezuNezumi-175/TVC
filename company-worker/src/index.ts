import { DurableObject } from "cloudflare:workers"
import { createCompanyState, type CompanyState } from "../../shared/company-state"
import type { GameEvent } from "../../shared/company-events"

interface CompanyObjectEnv {
  COMPANIES: DurableObjectNamespace<CompanyObject>
}

interface CompanyEnv extends CompanyObjectEnv {
  INTERNAL_TOKEN: string
  MONITORING_INTERNAL_TOKEN: string
  MONITORING: Fetcher
}

export default {
  async fetch(request: Request, env: CompanyEnv): Promise<Response> {
    const url = new URL(request.url)
    const match = url.pathname.match(/^\/internal\/rooms\/([A-Z0-9]{6})(?:\/(logs|incidents))?$/i)
    if (!match || request.method !== "GET") return Response.json({ error: "Not found" }, { status: 404 })
    if (!env.INTERNAL_TOKEN || request.headers.get("X-Company-Internal-Token") !== env.INTERNAL_TOKEN) {
      return Response.json({ error: "Unauthorized" }, { status: 401 })
    }

    const roomId = match[1].toUpperCase()
    const headers = { "X-Monitoring-Internal-Token": env.MONITORING_INTERNAL_TOKEN }
    if (match[2]) {
      const path = `/internal/rooms/${roomId}/${match[2]}${url.search}`
      return env.MONITORING.fetch(`https://monitoring.internal${path}`, { headers })
    }

    const id = env.COMPANIES.idFromName(roomId)
    const companyResponse = await env.COMPANIES.get(id).fetch(`https://company.internal/snapshot?roomId=${roomId}`)
    const company = await companyResponse.json<CompanyState>()
    const monitoringResponse = await env.MONITORING.fetch(`https://monitoring.internal/internal/rooms/${roomId}/summary`, { headers })
    if (!monitoringResponse.ok) return Response.json({ error: "Monitoring data is unavailable", company }, { status: 503 })
    const monitoring = await monitoringResponse.json<Record<string, unknown>>()
    return Response.json({ ...company, ...monitoring })
  },

  async queue(batch: MessageBatch<GameEvent>, env: CompanyEnv): Promise<void> {
    for (const message of batch.messages) {
      const event = message.body
      if (!isGameEvent(event)) {
        console.error("company.event.invalid", event)
        message.retry()
        continue
      }
      try {
        const id = env.COMPANIES.idFromName(event.roomId)
        const company = env.COMPANIES.get(id)
        const response = await company.fetch(`https://company.internal/events?roomId=${encodeURIComponent(event.roomId)}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event),
        })
        if (!response.ok) throw new Error(`Company event rejected: ${response.status}`)
        const result = await response.json<{ state?: CompanyState }>()
        const state = result.state ?? await (await company.fetch(`https://company.internal/snapshot?roomId=${encodeURIComponent(event.roomId)}`)).json<CompanyState>()
        const monitoringResponse = await env.MONITORING.fetch(`https://monitoring.internal/internal/rooms/${encodeURIComponent(event.roomId)}/events`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Monitoring-Internal-Token": env.MONITORING_INTERNAL_TOKEN },
          body: JSON.stringify({ event, state }),
        })
        if (!monitoringResponse.ok) throw new Error(`Monitoring event rejected: ${monitoringResponse.status}`)
        message.ack()
      } catch (error) {
        console.error("company.event.processing_failed", { eventId: event.eventId, roomId: event.roomId, error })
        message.retry()
      }
    }
  },
}

function isGameEvent(value: unknown): value is GameEvent {
  if (!value || typeof value !== "object") return false
  const event = value as Partial<GameEvent>
  return typeof event.eventId === "string" && typeof event.roomId === "string" &&
    /^[A-Z0-9]{6}$/i.test(event.roomId) && typeof event.matchId === "string" &&
    Number.isSafeInteger(event.sequence) && event.sequence! > 0 &&
    typeof event.timestamp === "number" && !!event.payload && typeof event.payload === "object" &&
    ["MATCH_STARTED", "TURN_COMPLETED", "BOARD_STATE_CONFIRMED", "MATCH_ENDED"].includes(String(event.type))
}

export class CompanyObject extends DurableObject<CompanyObjectEnv> {
  private queue: Promise<unknown> = Promise.resolve()
  constructor(state: DurableObjectState, env: CompanyObjectEnv) { super(state, env) }

  fetch(request: Request): Promise<Response> {
    const current = this.queue.then(() => this.handle(request))
    this.queue = current.catch(() => undefined)
    return current
  }

  private async handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    let state = await this.ctx.storage.get<CompanyState>("company")
    if (!state) {
      const roomId = url.searchParams.get("roomId")
      if (!roomId) return Response.json({ error: "roomId is required" }, { status: 400 })
      state = createCompanyState(roomId)
    }
    if (request.method === "GET" && url.pathname === "/snapshot") {
      await this.ctx.storage.put("company", state)
      return Response.json(state)
    }
    if (request.method !== "POST" || url.pathname !== "/events") return new Response("Not found", { status: 404 })
    const event = await request.json<unknown>()
    if (!isGameEvent(event) || event.roomId !== state.roomId) return Response.json({ error: "Invalid event" }, { status: 400 })
    if (state.processedEventIds.includes(event.eventId)) return Response.json({ accepted: true, duplicate: true, state })
    if (event.sequence <= state.lastSequence) return Response.json({ error: "Conflicting event sequence" }, { status: 409 })
    if (event.sequence !== state.lastSequence + 1) {
      return Response.json({ error: "Out-of-order event", expectedSequence: state.lastSequence + 1 }, { status: 409 })
    }
    if (event.type === "MATCH_STARTED") {
      const previousSequence = state.lastSequence
      const processedEventIds = state.processedEventIds
      state = createCompanyState(event.roomId, event.timestamp)
      state.lastSequence = previousSequence
      state.processedEventIds = processedEventIds
      state.matchId = event.matchId
    } else if (state.matchId && state.matchId !== event.matchId) {
      return Response.json({ error: "Event belongs to another match" }, { status: 409 })
    } else if (event.type === "TURN_COMPLETED" || event.type === "BOARD_STATE_CONFIRMED") {
      const turn = event.payload.turn ?? state.lastSequence
      const attackers = event.payload.attackerPieces ?? 0
      const defenders = event.payload.defenderPieces ?? 0
      const coreHits = event.payload.coreHits ?? 0
      const loads: Record<string, number> = {
        waf: 12 + attackers * 5, web: 18 + attackers * 4 + defenders,
        api: 20 + turn * 2 + attackers * 2, auth: 10 + attackers * 3,
        database: 12 + coreHits * 20 + attackers * 2,
      }
      for (const node of state.nodes) {
        const load = loads[node.id]
        if (load === undefined) continue
        node.simulatedLoad = Math.min(100, load)
        node.healthScore = Math.max(0, 100 - node.simulatedLoad * 0.65)
        node.status = node.healthScore < 45 ? "degraded" : "online"
        node.availability = node.status === "degraded" ? 98.5 : 99.99
        node.lastUpdated = event.timestamp
        const openIncident = state.incidents.find((incident) => incident.nodeId === node.id && incident.status === "OPEN")
        if (node.status === "degraded" && !openIncident) {
          state.incidents.push({
            id: `${event.eventId}:${node.id}`, title: `${node.name} の負荷上昇`,
            severity: node.simulatedLoad >= 85 ? "HIGH" : "MEDIUM", status: "OPEN",
            nodeId: node.id, createdAt: event.timestamp,
          })
        } else if (node.status === "online" && openIncident) {
          openIncident.status = "RESOLVED"
          openIncident.resolvedAt = event.timestamp
        }
      }
      for (const connection of state.connections) {
        const source = state.nodes.find((node) => node.id === connection.sourceNodeId)!
        const target = state.nodes.find((node) => node.id === connection.targetNodeId)!
        connection.status = source.status === "degraded" || target.status === "degraded" ? "degraded" : "active"
        connection.simulatedTraffic = Math.round(Math.max(source.simulatedLoad, target.simulatedLoad) * 5)
        connection.simulatedLatency = 10 + Math.round(connection.simulatedTraffic / 20)
      }
    }
    const degradedNodes = state.nodes.filter((node) => node.status === "degraded").length
    state.logs = [...state.logs, {
      id: event.eventId, timestamp: event.timestamp, level: degradedNodes ? "WARN" : "INFO",
      source: "simulation-engine", category: event.type,
      message: degradedNodes ? `${degradedNodes}個のノードで性能低下を検知しました。` : "企業システム状態を更新しました。",
      eventId: event.eventId, dataOrigin: "simulation",
    }].slice(-100)
    state.lastSequence = event.sequence
    state.processedEventIds = [...state.processedEventIds, event.eventId].slice(-256)
    state.updatedAt = event.timestamp
    await this.ctx.storage.put("company", state)
    return Response.json({ accepted: true, state })
  }
}
