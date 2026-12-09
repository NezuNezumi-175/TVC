const API_BASE_URL = 'http://127.0.0.1:3000'

// 部屋情報
export interface RoomView {
  room_id: string
  host_ready: boolean
  guest_ready: boolean
  guest_joined: boolean
  started: boolean
}

// API共通処理
async function request<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  })

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.error || '通信に失敗しました')
  }

  return data as T
}

// 部屋作成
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

// 部屋参加
export async function joinRoom(roomId: string) {
  return request<{
    room_id: string
    player_token: string
    role: string
    room: RoomView
  }>(`/api/rooms/${encodeURIComponent(roomId)}/join`, {
    method: 'POST',
  })
}

// 部屋情報取得
export async function getRoom(roomId: string) {
  return request<RoomView>(
    `/api/rooms/${encodeURIComponent(roomId)}`
  )
}

// 準備状態変更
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

// ゲーム開始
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
