import { DurableObject } from "cloudflare:workers"
import { createCompanyState, type CompanyState, type CorporateLog } from "../../shared/company-state"
import type { GameEvent } from "../../shared/company-events"
import { applyBoardSimulation } from "./simulation"
import { attachCompanySystems } from "./systems"
import { handleBusiness, syncGameEventBusiness } from "./business"

interface CompanyObjectEnv {
  COMPANIES: DurableObjectNamespace<CompanyObject>
}

interface CompanyEnv extends CompanyObjectEnv {
  ASSETS: Fetcher
  DB: D1Database
  INTERNAL_TOKEN: string
  MONITORING_INTERNAL_TOKEN: string
  MONITORING: Fetcher
}

export default {
  async fetch(request: Request, env: CompanyEnv): Promise<Response> {
    const url = new URL(request.url)
    if (/^\/rooms\/[A-Z0-9]{6}\/virtual_company(?:\/.*)?$/i.test(url.pathname)) {
      const assetPath = url.pathname.replace(/^\/rooms\/[A-Z0-9]{6}\/virtual_company(?=\/|$)/i, "") || "/"
      return env.ASSETS.fetch(new Request(new URL(assetPath, url.origin), request))
    }
    const businessMatch = url.pathname.match(/^\/internal\/rooms\/([A-Z0-9]{6})\/admin(?:\/.*)?$/i)
    if (businessMatch) {
      if (!env.INTERNAL_TOKEN || request.headers.get("X-Company-Internal-Token") !== env.INTERNAL_TOKEN) return Response.json({ error: "Unauthorized" }, { status: 401 })
      return handleBusiness(request, env.DB, businessMatch[1].toUpperCase())
    }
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
        await syncGameEventBusiness(env.DB, event.roomId, event, state.services.map(({ id, status }) => ({ id, status })))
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
  const knownPieces = ["Distributed", "Anonymous", "Attack", "DDoS", "Trojan", "Vpn", "FW", "DDoSScrubbing", "Secure", "AntiVirus", "Backup"]
  const counts: unknown = event.payload?.pieceCounts
  const validCounts = counts === undefined || (
    !!counts && typeof counts === "object" && !Array.isArray(counts) &&
    Object.entries(counts).every(([piece, count]) => knownPieces.includes(piece) && Number.isSafeInteger(count) && (count as number) >= 0)
  )
  return validCounts && typeof event.eventId === "string" && typeof event.roomId === "string" &&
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
      state = attachCompanySystems(createCompanyState(roomId))
    } else {
      state.lastSimulation ??= null
      state.incidents ??= []
      state.logs ??= []
      state.processedEventIds ??= []
      state.services ??= []
      const defaults = createCompanyState(state.roomId)
      state.nodes = defaults.nodes.map((node) => {
        const saved = state!.nodes.find((item) => item.id === node.id)
        return saved ? { ...node, ...saved, zone: saved.zone ?? node.zone, importance: saved.importance ?? node.importance } : node
      })
      state.connections = defaults.connections.map((connection) => state!.connections.find((item) => item.id === connection.id) ?? connection)
      if (state.services.length === 0) attachCompanySystems(state)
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
      state = attachCompanySystems(createCompanyState(event.roomId, event.timestamp))
      state.lastSequence = previousSequence
      state.processedEventIds = processedEventIds
      state.matchId = event.matchId
    } else if (state.matchId && state.matchId !== event.matchId) {
      return Response.json({ error: "Event belongs to another match" }, { status: 409 })
    } else if (["TURN_COMPLETED", "BOARD_STATE_CONFIRMED", "MATCH_ENDED"].includes(event.type)) {
      applyBoardSimulation(state, event)
    }
    const degradedNodes = state.nodes.filter((node) => node.status === "degraded").length
    const offlineNodes = state.nodes.filter((node) => node.status === "offline").length
    const pieceCount = event.payload.pieceCounts
      ? Object.values(event.payload.pieceCounts).reduce((sum, count) => sum + (count ?? 0), 0)
      : event.payload.attackerPieces ?? 0
    const logLevel: CorporateLog["level"] = degradedNodes || offlineNodes ? "WARN" : "INFO"
    const log: CorporateLog = {
      id: event.eventId, timestamp: event.timestamp, level: logLevel,
      source: "simulation-engine", category: event.type,
      message: `盤面集計を適用: 駒${pieceCount}個、コア被害${event.payload.coreHits ?? 0}回、バックアップ${event.payload.backupCount ?? 0}/3。性能低下${degradedNodes}ノード、停止${offlineNodes}ノード。`,
      eventId: event.eventId, dataOrigin: "simulation",
    }
    state.logs = [...state.logs, log].slice(-100)
    state.lastSequence = event.sequence
    state.processedEventIds = [...state.processedEventIds, event.eventId].slice(-256)
    state.updatedAt = event.timestamp
    await this.ctx.storage.put("company", state)
    return Response.json({ accepted: true, state })
  }
}
