import { DurableObject } from "cloudflare:workers"
import { createCompanyState, type CompanyState, type CorporateLog } from "../../../shared/company-state"
import type { CompanyObjectEnv } from "../env"
import { isGameEvent } from "../features/simulation/game-event"
import { applyBoardSimulation } from "../features/simulation/service"
import { attachCompanySystems } from "../systems"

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
