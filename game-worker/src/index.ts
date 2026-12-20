import { applyGameMessage, gameSummary, gameView, newGame, parseGame } from "./game"
import { sideOf } from "./pieces"
import { DurableObject } from "cloudflare:workers"
import type { GameEvent } from "../../shared/company-events"

export interface Env {
  DB: D1Database
  ROOMS: DurableObjectNamespace<RoomObject>
  ASSETS: Fetcher
  COMPANY: Fetcher
  COMPANY_EVENTS: Queue<GameEvent>
  COMPANY_INTERNAL_TOKEN: string
}

type Room = {
  room_id: string
  host_token: string
  guest_token: string | null
  host_ready: boolean
  guest_ready: boolean
  started: boolean
  host_rematch_ready: boolean
  guest_rematch_ready: boolean
  game_state: unknown | null
}

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Access-Control-Allow-Origin": "*" } })

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

function view(room: Room) {
  const game = room.game_state as { phase?: string; turn?: number; core_hits?: number; winner?: string | null } | null
  return {
    room_id: room.room_id, host_ready: room.host_ready, guest_ready: room.guest_ready,
    guest_joined: room.guest_token !== null, started: room.started,
    host_rematch_ready: room.host_rematch_ready, guest_rematch_ready: room.guest_rematch_ready,
    game: game ? gameSummary(parseGame(room.game_state)) : null,
  }
}

function companyPayload(game: ReturnType<typeof parseGame>, winner?: string) {
  const pieceCounts: Record<string, number> = {}
  const pieces = game.board.tiles.flatMap((tile) => {
    if (!tile.piece) return []
    pieceCounts[tile.piece] = (pieceCounts[tile.piece] ?? 0) + 1
    return [sideOf(tile.piece)]
  })
  return {
    turn: game.turn,
    attackerPieces: pieces.filter((side) => side === "Attacker").length,
    defenderPieces: pieces.filter((side) => side === "Defender").length,
    coreHits: game.core_hits,
    backupCount: game.board.tiles.filter((tile) => tile.piece === "Backup").length,
    pieceCounts,
    boardPieces: game.board.tiles.flatMap((tile) => tile.piece ? [{ kind: tile.piece, side: sideOf(tile.piece), q: tile.coord.q, r: tile.coord.r, placedTurn: tile.placed_turn }] : []),
    attackerFlags: game.flags.attacker,
    defenderFlags: game.flags.defender,
    attackEvents: game.attack_events.map((event) => ({
      side: event.side, q: event.coord.q, r: event.coord.r, sourcePiece: event.source_piece,
      outcome: event.outcome, targetPiece: event.target_piece, destroyedPiece: event.destroyed_piece, barrierPiece: event.barrier_piece,
    })),
    winner,
  }
}

function asRoom(row: Record<string, unknown>): Room {
  return {
    room_id: String(row.room_id), host_token: String(row.host_token),
    guest_token: row.guest_token == null ? null : String(row.guest_token),
    host_ready: Boolean(row.host_ready), guest_ready: Boolean(row.guest_ready),
    started: Boolean(row.started), host_rematch_ready: Boolean(row.host_rematch_ready),
    guest_rematch_ready: Boolean(row.guest_rematch_ready),
    game_state: row.game_state == null ? null : JSON.parse(String(row.game_state)),
  }
}

async function loadRoom(env: Env, id: string): Promise<Room> {
  const row = await env.DB.prepare("SELECT * FROM rooms WHERE room_id = ?").bind(id).first<Record<string, unknown>>()
  if (!row) throw new HttpError(404, "Room not found")
  const room = asRoom(row)
  let compatible = true
  if (room.game_state !== null) {
    try { parseGame(room.game_state) } catch { compatible = false }
  }
  const resetLobby = room.started && (room.game_state === null || !compatible)
  if (resetLobby || !compatible) {
    room.game_state = null
    if (resetLobby) {
      room.started = false
      room.host_ready = false
      room.guest_ready = false
    }
    await env.DB.prepare("UPDATE rooms SET game_state=NULL,started=?,host_ready=?,guest_ready=? WHERE room_id=?")
      .bind(+room.started, +room.host_ready, +room.guest_ready, id).run()
  }
  return room
}

function roomStub(env: Env, id: string) {
  return env.ROOMS.get(env.ROOMS.idFromName(id))
}

function createRoomId(): string {
  const range = 0x1_0000_0000
  const space = 36 ** 6
  const ceiling = Math.floor(range / space) * space
  const value = new Uint32Array(1)
  do { crypto.getRandomValues(value) } while (value[0] >= ceiling)
  return (value[0] % space).toString(36).padStart(6, "0").toUpperCase()
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } })
    try {
      if (url.pathname === "/" && request.method === "GET") return new Response("Cracker vs Company Server is Running!")
      if (url.pathname.startsWith("/company-api/")) {
        const browserOrigin = request.headers.get("Origin")
        const loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost"
        const localCompanyFrontendOrigin = browserOrigin === "http://127.0.0.1:5174" || browserOrigin === "http://localhost:5174"
        if (request.method !== "GET" && request.method !== "HEAD" && browserOrigin && browserOrigin !== url.origin && !(loopback && localCompanyFrontendOrigin)) {
          return json({ error: "リクエスト元を確認できません" }, 403)
        }
        const target = new Request(`https://company.internal${url.pathname}${url.search}`, request)
        const headers = new Headers(target.headers)
        headers.set("X-Company-Internal-Token", env.COMPANY_INTERNAL_TOKEN)
        headers.set("X-Company-Forwarded-Origin", browserOrigin ?? url.origin)
        return env.COMPANY.fetch(new Request(target, { headers }))
      }
      if (/^\/rooms\/[A-Z0-9]{6}\/virtual_company(?:\/.*)?$/i.test(url.pathname)) {
        return env.COMPANY.fetch(new Request(`https://company.internal${url.pathname}${url.search}`, request))
      }
      const match = url.pathname.match(/^\/api\/rooms(?:\/([A-Z0-9]{6})(?:\/(join|ready|start|rematch|leave|game|ws|game\/action|company|company\/logs|company\/incidents|company\/admin(?:\/[a-z-]+(?:\/[A-Za-z0-9_-]+)?(?:\/[a-z-]+)?)?))?)?$/i)
      if (!match) return url.pathname.startsWith("/api/") ? json({ error: "Not found" }, 404) : env.ASSETS.fetch(request)
      const [, rawId, action] = match
      const id = rawId?.toUpperCase()
      if (!id && request.method === "POST") {
        const token = crypto.randomUUID()
        let roomId = ""
        for (let attempt = 0; attempt < 8; attempt++) {
          roomId = createRoomId()
          try {
            await env.DB.prepare("INSERT INTO rooms(room_id,host_token) VALUES(?,?)").bind(roomId, token).run()
            break
          } catch (error) {
            if (attempt === 7) throw error
          }
        }
        const room: Room = { room_id: roomId, host_token: token, guest_token: null, host_ready: false, guest_ready: false, started: false, host_rematch_ready: false, guest_rematch_ready: false, game_state: null }
        await roomStub(env, roomId).fetch(`https://room/${roomId}/init`, { method: "POST", body: JSON.stringify(room) })
        return json({ room_id: roomId, player_token: token, role: "host", room: view(room) }, 201)
      }
      if (!id) return json({ error: "Not found" }, 404)
      if (action === "ws") return roomStub(env, id).fetch(request)

      const result = await roomStub(env, id).fetch(new Request(`https://room/${id}/${action ?? "room"}${url.search}`, {
        method: request.method,
        headers: request.headers,
        body: request.method === "GET" ? undefined : request.body,
      }))
      return result
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status)
      console.error("request.failed", error)
      return json({ error: "Internal server error" }, 500)
    }
  },
}

export class RoomObject extends DurableObject<Env> {
  private requestQueue: Promise<unknown> = Promise.resolve()
  constructor(state: DurableObjectState, env: Env) { super(state, env) }

  async fetch(request: Request): Promise<Response> {
    const current = this.requestQueue.then(() => this.handle(request))
    this.requestQueue = current.catch(() => undefined)
    return current
  }

  private async handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const [, roomId, operation] = (url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{6})\/(ws)$/i)
      ?? url.pathname.match(/^\/([A-Z0-9]{6})\/(.*)$/i)) ?? []
    if (!roomId || !operation) return json({ error: "Not found" }, 404)
    if (operation === "init" && request.method === "POST") {
      await this.ctx.storage.put("room", await request.json<Room>())
      return new Response("ok")
    }
    if (operation === "ws") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected websocket", { status: 426 })
      let room: Room
      try { room = await this.room(roomId) }
      catch (error) { return error instanceof HttpError ? json({ error: error.message }, error.status) : json({ error: "Internal server error" }, 500) }
      const token = url.searchParams.get("token")
      if (token !== room.host_token && token !== room.guest_token) return json({ error: "Invalid player token" }, 401)
      const pair = new WebSocketPair()
      this.ctx.acceptWebSocket(pair[1])
      pair[1].send(JSON.stringify(view(room)))
      return new Response(null, { status: 101, webSocket: pair[0] })
    }
    let room: Room
    try {
      room = await this.room(roomId)
    } catch (error) {
      return error instanceof HttpError ? json({ error: error.message }, error.status) : json({ error: "Internal server error" }, 500)
    }
    try {
      if (operation === "company" || operation === "company/logs" || operation === "company/incidents") {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed")
        const token = url.searchParams.get("token")
        if (token !== room.host_token && token !== room.guest_token) throw new HttpError(401, "Invalid player token")
        const filters = new URLSearchParams(url.searchParams)
        filters.delete("token")
        const suffix = operation === "company" ? "" : operation.slice("company".length)
        return this.env.COMPANY.fetch(`https://company.internal/internal/rooms/${roomId}${suffix}?${filters.toString()}`, {
          headers: { "X-Company-Internal-Token": this.env.COMPANY_INTERNAL_TOKEN },
        })
      }
      if (operation.startsWith("company/admin")) {
        let body: Record<string, unknown> = {}
        if (request.method !== "GET") body = await request.json<Record<string, unknown>>()
        const token = request.method === "GET" ? url.searchParams.get("token") : String(body.player_token ?? "")
        if (token !== room.host_token && token !== room.guest_token) throw new HttpError(401, "Invalid player token")
        delete body.player_token
        const filters = new URLSearchParams(url.searchParams); filters.delete("token")
        const suffix = operation.slice("company/admin".length)
        return this.env.COMPANY.fetch(`https://company.internal/internal/rooms/${roomId}/admin${suffix}${filters.size ? `?${filters}` : ""}`, {
          method: request.method, headers: { "Content-Type": "application/json", "X-Company-Internal-Token": this.env.COMPANY_INTERNAL_TOKEN },
          body: request.method === "GET" || request.method === "DELETE" ? undefined : JSON.stringify(body),
        })
      }
      let publishMatchStarted = false
      if (operation === "room" && request.method === "GET") return json(view(room))
      if (operation === "join" && request.method === "POST") {
        if (room.started) throw new HttpError(409, "Game has already started")
        if (room.guest_token) throw new HttpError(409, "Room is full")
        room.guest_token = crypto.randomUUID()
        await this.save(room)
        return json({ room_id: room.room_id, player_token: room.guest_token, role: "guest", room: view(room) })
      }
      if (operation === "game" && request.method === "GET") {
        const playerToken = url.searchParams.get("token")
        const playerSide = playerToken === room.host_token ? "Attacker" : playerToken === room.guest_token ? "Defender" : null
        if (!playerSide) throw new HttpError(401, "Invalid player token")
        if (!room.game_state) throw new HttpError(409, "Game has not started")
        return json(gameView(parseGame(room.game_state), playerSide))
      }
      const body = request.method === "POST" ? await request.json<Record<string, unknown>>() : {}
      const token = String(body.player_token ?? "")
      const side = token === room.host_token ? "host" : token === room.guest_token ? "guest" : null
      if (!side) throw new HttpError(401, "Invalid player token")
      if (operation === "leave") {
        await this.env.DB.prepare("DELETE FROM rooms WHERE room_id = ?").bind(room.room_id).run()
        await this.ctx.storage.deleteAll()
        this.broadcast({ deleted: true })
        return json({ deleted: true })
      }
      if (operation === "ready") {
        if (room.started) throw new HttpError(409, "Game has already started")
        if (side === "host") room.host_ready = Boolean(body.ready); else room.guest_ready = Boolean(body.ready)
      } else if (operation === "start") {
        if (side !== "host") throw new HttpError(403, "Only the host can start the game")
        if (!room.guest_token || !room.host_ready || !room.guest_ready) throw new HttpError(409, "Both players must be ready")
        room.started = true
        room.game_state = newGame()
        await this.ctx.storage.put("companyMatchId", crypto.randomUUID())
        publishMatchStarted = true
      } else if (operation === "rematch") {
        if (!room.game_state || !parseGame(room.game_state).winner) throw new HttpError(409, "Game has not ended")
        if (side === "host") room.host_rematch_ready = Boolean(body.ready); else room.guest_rematch_ready = Boolean(body.ready)
        if (room.host_rematch_ready && room.guest_rematch_ready) {
          room.game_state = newGame()
          room.host_rematch_ready = room.guest_rematch_ready = false
          await this.ctx.storage.put("companyMatchId", crypto.randomUUID())
          publishMatchStarted = true
        }
      } else if (operation === "game/action") {
        if (!room.game_state) throw new HttpError(409, "Game has not started")
        if (!body.message || typeof body.message !== "object" || Array.isArray(body.message)) throw new HttpError(400, "Invalid game action")
        const message = body.message as Record<string, unknown>
        const game = structuredClone(parseGame(room.game_state))
        const previousPhase = game.phase
        const previousTurn = game.turn
        const playerSide = side === "host" ? "Attacker" : "Defender"
        const gameView = applyGameMessage(game, playerSide, message)
        room.game_state = game
        await this.save(room)
        if (game.turn !== previousTurn || game.winner) {
          await this.publishCompanyEvent(game.winner ? "MATCH_ENDED" : "TURN_COMPLETED", room, companyPayload(game, game.winner ?? undefined))
        } else if (message.type === "confirm" && game.phase !== previousPhase) {
          await this.publishCompanyEvent("BOARD_STATE_CONFIRMED", room, companyPayload(game))
        }
        this.broadcast(view(room))
        return json(gameView)
      } else throw new HttpError(404, "Not found")
      await this.save(room)
      if (publishMatchStarted) await this.publishCompanyEvent("MATCH_STARTED", room, { turn: 1 })
      this.broadcast(view(room))
      return json(view(room))
    } catch (error) {
      const status = error instanceof HttpError ? error.status : operation === "game/action" ? 409 : 500
      return json({ error: error instanceof Error ? error.message : "Internal server error" }, status)
    }
  }

  async webSocketMessage(_socket: WebSocket, _message: string | ArrayBuffer) {}
  async webSocketClose(_socket: WebSocket, _code: number, _reason: string, _wasClean: boolean) {}
  async webSocketError(socket: WebSocket) { socket.close(1011, "WebSocket error") }
  async alarm() { await this.flushCompanyOutbox() }

  private async room(id: string): Promise<Room> {
    const room = await loadRoom(this.env, id)
    await this.ctx.storage.put("room", room)
    return room
  }
  private async save(room: Room) {
    const saved = await this.env.DB.prepare("UPDATE rooms SET guest_token=?,host_ready=?,guest_ready=?,started=?,host_rematch_ready=?,guest_rematch_ready=?,game_state=? WHERE room_id=?")
      .bind(room.guest_token, +room.host_ready, +room.guest_ready, +room.started, +room.host_rematch_ready, +room.guest_rematch_ready, room.game_state ? JSON.stringify(room.game_state) : null, room.room_id).run()
    if (saved.meta.changes === 0) throw new HttpError(404, "Room not found")
    await this.ctx.storage.put("room", room)
  }
  private async publishCompanyEvent(
    type: GameEvent["type"],
    room: Room,
    payload: GameEvent["payload"],
  ) {
    try {
      const matchId = await this.ctx.storage.get<string>("companyMatchId")
      if (!matchId) return
      const sequence = (await this.ctx.storage.get<number>("companyEventSequence")) ?? 0
      const outbox = (await this.ctx.storage.get<GameEvent[]>("companyEventOutbox")) ?? []
      const event: GameEvent = {
        eventId: `${matchId}:${sequence + outbox.length + 1}`, roomId: room.room_id, matchId,
        sequence: sequence + outbox.length + 1, type, timestamp: Date.now(), payload,
      }
      await this.ctx.storage.put("companyEventOutbox", [...outbox, event])
      await this.flushCompanyOutbox()
    } catch (error) {
      console.error("company.event.publish_failed", { roomId: room.room_id, type, error })
    }
  }
  private async flushCompanyOutbox() {
    const outbox = (await this.ctx.storage.get<GameEvent[]>("companyEventOutbox")) ?? []
    while (outbox.length) {
      const event = outbox[0]
      try {
        await this.env.COMPANY_EVENTS.send(event)
        const sequence = (await this.ctx.storage.get<number>("companyEventSequence")) ?? 0
        await this.ctx.storage.put("companyEventSequence", Math.max(sequence, event.sequence))
        outbox.shift()
        await this.ctx.storage.put("companyEventOutbox", outbox)
      } catch (error) {
        console.error("company.event.publish_failed", { roomId: event.roomId, type: event.type, error })
        await this.ctx.storage.setAlarm(Date.now() + 5000)
        return
      }
    }
    await this.ctx.storage.deleteAlarm()
  }
  private broadcast(data: unknown) {
    const payload = JSON.stringify(data)
    for (const socket of this.ctx.getWebSockets()) { try { socket.send(payload) } catch { socket.close() } }
  }
}

