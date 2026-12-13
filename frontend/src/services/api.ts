
const API_BASE_URL = 'http://127.0.0.1:3000'

// ==========================================
// 部屋情報の型定義
// ==========================================

export interface RoomView {
  room_id: string
  host_ready: boolean
  guest_ready: boolean
  guest_joined: boolean
  started: boolean
  host_rematch_ready: boolean
  guest_rematch_ready: boolean
  game: GamePublicView | null
}

export type PlayerRole = 'attacker' | 'defender'
export type CardKind = 'occupy' | 'attack' | 'base'

export interface GameCard {
  id: number
  kind: CardKind
  damage: number | null
}

export interface GameCell {
  id: string
  ring: number
  sector: number
  midpoint: boolean
  neighbors: string[]
  base_health: number | null
  occupied_by_attacker: boolean
}

export interface GameLegalTargets {
  occupy: string[]
  attacker_attack: string[]
  defender_attack: string[]
  base: string[]
}

export interface GamePublicView {
  cells: GameCell[]
  core_health: number
  attacker_health: number
  round: number
  active_role: PlayerRole
  phase: 'choosing_position' | 'playing'
  winner: PlayerRole | null
  attacker_hand_size: number
  defender_hand_size: number
  attacker_deck_size: number
  defender_deck_size: number
  legal_targets: GameLegalTargets
}

export interface GameView {
  public: GamePublicView
  hand: GameCard[]
}

export type GameAction =
  | { kind: 'occupy'; card_id: number; target_id: string }
  | { kind: 'attack'; card_id: number; target_id: string }
  | { kind: 'base'; card_id: number; target_id: string }

export interface QueuedGameAction {
  action: GameAction
  card: GameCard
}

// ==========================================
// API共通処理
// ==========================================

async function request<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(
    `${API_BASE_URL}${path}`,
    {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    }
  )

  const data = await response.json()

  if (!response.ok) {
    throw new Error(
      data.error || '通信に失敗しました'
    )
  }

  return data as T
}

// ==========================================
// 部屋作成
// ==========================================

export async function createRoom() {
  return request<{
    room_id: string
    player_token: string
    role: string
    room: RoomView
  }>('/api/rooms', {
    method: 'POST',
  })
}

// ==========================================
// 部屋参加
// ==========================================

export async function joinRoom(roomId: string) {
  return request<{
    room_id: string
    player_token: string
    role: string
    room: RoomView
  }>(
    `/api/rooms/${encodeURIComponent(roomId)}/join`,
    {
      method: 'POST',
    }
  )
}

// ==========================================
// 部屋情報取得
// ==========================================

export async function getRoom(roomId: string) {
  return request<RoomView>(
    `/api/rooms/${encodeURIComponent(roomId)}`
  )
}

// ==========================================
// 準備状態変更
// ==========================================

export async function setReady(
  roomId: string,
  playerToken: string,
  ready: boolean
) {
  return request<RoomView>(
    `/api/rooms/${encodeURIComponent(roomId)}/ready`,
    {
      method: 'POST',
      body: JSON.stringify({
        player_token: playerToken,
        ready,
      }),
    }
  )
}

// ==========================================
// ゲーム開始
// ==========================================

export async function startGame(
  roomId: string,
  playerToken: string
) {
  return request<RoomView>(
    `/api/rooms/${encodeURIComponent(roomId)}/start`,
    {
      method: 'POST',
      body: JSON.stringify({
        player_token: playerToken,
      }),
    }
  )
}

export async function setRematchReady(
  roomId: string,
  playerToken: string,
  ready: boolean
) {
  return request<RoomView>(
    `/api/rooms/${encodeURIComponent(roomId)}/rematch`,
    {
      method: 'POST',
      body: JSON.stringify({ player_token: playerToken, ready }),
    }
  )
}

export async function leaveRoom(roomId: string, playerToken: string) {
  return request<{ deleted: boolean }>(
    `/api/rooms/${encodeURIComponent(roomId)}/leave`,
    {
      method: 'POST',
      body: JSON.stringify({ player_token: playerToken }),
    }
  )
}

export async function getGame(roomId: string, playerToken: string) {
  return request<GameView>(
    `/api/rooms/${encodeURIComponent(roomId)}/game?token=${encodeURIComponent(playerToken)}`
  )
}

export async function chooseGamePosition(
  roomId: string,
  playerToken: string,
  positionId: string
) {
  return request<GameView>(
    `/api/rooms/${encodeURIComponent(roomId)}/game/position`,
    {
      method: 'POST',
      body: JSON.stringify({
        player_token: playerToken,
        position_id: positionId,
      }),
    }
  )
}

export async function submitGameTurn(
  roomId: string,
  playerToken: string,
  actions: GameAction[]
) {
  return request<GameView>(
    `/api/rooms/${encodeURIComponent(roomId)}/game/turn`,
    {
      method: 'POST',
      body: JSON.stringify({
        player_token: playerToken,
        actions,
      }),
    }
  )
}

// ==========================================
// WebSocket接続
// ==========================================

export function connectRoomSocket(
  roomId: string,
  playerToken: string,
  onUpdate: (room: RoomView) => void,
  onError?: (message: string) => void
): WebSocket {

  const url =
    `ws://127.0.0.1:3000/api/rooms/${encodeURIComponent(roomId)}/ws` +
    `?token=${encodeURIComponent(playerToken)}`

  const socket = new WebSocket(url)

  socket.addEventListener('message', (event) => {
    try {
      const room = JSON.parse(
        String(event.data)
      ) as RoomView

      onUpdate(room)
    } catch {
      onError?.('受信データの解析に失敗しました')
    }
  })

  socket.addEventListener('error', () => {
    onError?.('WebSocket接続に失敗しました')
  })

  return socket
}
