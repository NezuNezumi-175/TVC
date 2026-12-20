import type {
  ClientMessage,
  GameView,
  HexRoomView,
  RoomSessionResponse,
} from "../types/hexGame";

export interface CompanyNode {
  id: string; name: string; type: string;
  status: "online" | "degraded" | "offline" | "maintenance" | "compromised";
  healthScore: number; availability: number; simulatedLoad: number; simulatedCapacity: number; lastUpdated: number;
}
export interface CompanyConnection {
  id: string; sourceNodeId: string; targetNodeId: string;
  status: "active" | "degraded" | "blocked"; simulatedLatency: number; simulatedTraffic: number;
}
export interface CompanyBoardMap {
  pieces: Array<{ kind: string; side: "Attacker" | "Defender"; q: number; r: number; placedTurn: number }>;
  attackerFlags: Array<{ q: number; r: number }>;
  defenderFlags: Array<{ q: number; r: number }>;
  attackEvents: Array<{ side: "Attacker" | "Defender"; q: number; r: number; sourcePiece?: string; outcome?: string; targetPiece?: string; destroyedPiece?: string }>;
}
export interface CompanySimulation {
  rulesVersion: number; eventId: string; turn: number; pieceCounts: Record<string, number>;
  coreHits: number; backupCount: number; nodes: Array<{ nodeId: string; pressure: number; mitigation: number; load: number; status: string }>;
  boardMap?: CompanyBoardMap;
}
export interface CompanySnapshot {
  schemaVersion: 1; roomId: string; matchId: string | null; lastSequence: number;
  nodes: CompanyNode[]; connections: CompanyConnection[];
  incidents: Array<{ id: string; title: string; severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; status: "OPEN" | "RESOLVED"; nodeId: string; createdAt: number; resolvedAt?: number }>;
  logs: Array<{ id: string; timestamp: number; level: "INFO" | "WARN" | "ERROR"; source: string; category: string; message: string; eventId: string; dataOrigin: "simulation" }>;
  database: { users: number; orders: number; documents: number; eventHistory: number };
  runtime: { responseTimeMs: number; dataOrigin: "runtime" };
  lastSimulation: CompanySimulation | null;
  createdAt: number; updatedAt: number;
}
export interface CompanyLog {
  id: string; eventId: string; category: string; level: "INFO" | "WARN" | "ERROR";
  message: string; timestamp: number; matchId: string; dataOrigin: "simulation";
}

export function getCompanySnapshot(roomId: string, playerToken: string): Promise<CompanySnapshot> {
  const id = encodeURIComponent(roomId.toUpperCase());
  return request<CompanySnapshot>(`/api/rooms/${id}/company?token=${encodeURIComponent(playerToken)}`);
}

export function getCompanyLogs(roomId: string, playerToken: string, filters: { level?: string; category?: string; q?: string } = {}): Promise<{ logs: CompanyLog[] }> {
  const params = new URLSearchParams({ token: playerToken });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return request<{ logs: CompanyLog[] }>(`/api/rooms/${encodeURIComponent(roomId.toUpperCase())}/company/logs?${params.toString()}`);
}

const DEFAULT_API_BASE_URL = import.meta.env.DEV
  ? "http://127.0.0.1:8787"
  : window.location.origin;
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, "");

const WEBSOCKET_BASE_URL = (
  import.meta.env.VITE_WEBSOCKET_BASE_URL || API_BASE_URL.replace(/^http/, "ws")
).replace(/\/+$/, "");

class ApiRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function tokenKey(roomId: string): string {
  return `cvc:${roomId}:token`;
}

function roleKey(roomId: string): string {
  return `cvc:${roomId}:role`;
}

export function savePlayerSession(
  roomId: string,
  token: string,
  role?: string,
): void {
  sessionStorage.setItem(tokenKey(roomId), token);
  if (role) {
    sessionStorage.setItem(roleKey(roomId), role);
  }
}

export function loadPlayerToken(roomId: string): string | null {
  return sessionStorage.getItem(tokenKey(roomId));
}

export function loadPlayerRole(roomId: string): string | null {
  return sessionStorage.getItem(roleKey(roomId));
}

export function clearPlayerSession(roomId: string): void {
  sessionStorage.removeItem(tokenKey(roomId));
  sessionStorage.removeItem(roleKey(roomId));
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  const rawText = await response.text();
  let data: unknown = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `通信に失敗しました（${response.status}）`;
    throw new ApiRequestError(message, response.status);
  }

  return data as T;
}

export async function createHexRoom(): Promise<RoomSessionResponse> {
  const res = await request<RoomSessionResponse>("/api/rooms", {
    method: "POST",
  });
  savePlayerSession(res.room_id, res.player_token, res.role);
  return res;
}

export async function joinHexRoom(
  roomId: string,
): Promise<RoomSessionResponse> {
  const normalizedId = roomId.trim().toUpperCase();
  const res = await request<RoomSessionResponse>(
    `/api/rooms/${encodeURIComponent(normalizedId)}/join`,
    { method: "POST" },
  );
  savePlayerSession(res.room_id, res.player_token, res.role);
  return res;
}

export async function getHexRoom(roomId: string): Promise<HexRoomView> {
  return request<HexRoomView>(`/api/rooms/${encodeURIComponent(roomId)}`);
}

export async function setHexReady(
  roomId: string,
  playerToken: string,
  ready: boolean,
): Promise<HexRoomView> {
  return request<HexRoomView>(
    `/api/rooms/${encodeURIComponent(roomId)}/ready`,
    {
      method: "POST",
      body: JSON.stringify({ player_token: playerToken, ready }),
    },
  );
}

export async function startHexGame(
  roomId: string,
  playerToken: string,
): Promise<HexRoomView> {
  return request<HexRoomView>(
    `/api/rooms/${encodeURIComponent(roomId)}/start`,
    {
      method: "POST",
      body: JSON.stringify({ player_token: playerToken }),
    },
  );
}

export async function setHexRematchReady(
  roomId: string,
  playerToken: string,
  ready: boolean,
): Promise<HexRoomView> {
  return request<HexRoomView>(
    `/api/rooms/${encodeURIComponent(roomId)}/rematch`,
    {
      method: "POST",
      body: JSON.stringify({ player_token: playerToken, ready }),
    },
  );
}

export async function leaveHexRoom(
  roomId: string,
  playerToken: string,
): Promise<{ deleted: boolean }> {
  try {
    const res = await request<{ deleted: boolean }>(
      `/api/rooms/${encodeURIComponent(roomId)}/leave`,
      {
        method: "POST",
        body: JSON.stringify({ player_token: playerToken }),
      },
    );
    clearPlayerSession(roomId);
    return res;
  } catch (error) {
    // The other player may already have deleted the room. In that case this
    // player has nothing left to leave, so complete the local exit as well.
    if (error instanceof ApiRequestError && error.status === 404) {
      clearPlayerSession(roomId);
      return { deleted: false };
    }
    throw error;
  }
}

export async function getHexGame(
  roomId: string,
  playerToken: string,
): Promise<GameView> {
  return request<GameView>(
    `/api/rooms/${encodeURIComponent(roomId)}/game?token=${encodeURIComponent(playerToken)}`,
  );
}

export async function sendGameAction(
  roomId: string,
  playerToken: string,
  message: ClientMessage,
): Promise<GameView> {
  return request<GameView>(
    `/api/rooms/${encodeURIComponent(roomId)}/game/action`,
    {
      method: "POST",
      body: JSON.stringify({
        player_token: playerToken,
        message,
      }),
    },
  );
}

export function connectHexRoomSocket(
  roomId: string,
  playerToken: string,
  onRoomUpdate: (room: HexRoomView) => void,
  onError?: (message: string) => void,
): WebSocket {
  const url =
    `${WEBSOCKET_BASE_URL}/api/rooms/${encodeURIComponent(roomId)}/ws` +
    `?token=${encodeURIComponent(playerToken)}`;

  const socket = new WebSocket(url);

  socket.addEventListener("message", (event) => {
    try {
      const room = JSON.parse(String(event.data)) as HexRoomView;
      onRoomUpdate(room);
    } catch {
      onError?.("WebSocket通知の解析に失敗しました");
    }
  });

  socket.addEventListener("error", () => {
    onError?.("WebSocket接続でエラーが発生しました");
  });

  return socket;
}
