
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
