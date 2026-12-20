export type BusinessResource = "departments" | "employees" | "customers" | "contracts" | "invoices" | "assets" | "services" | "incidents";

export type CompanyRole = "owner" | "hr" | "finance" | "sales" | "operations" | "auditor";
export type CompanyUser = { id: string; email: string; display_name: string; role: CompanyRole; status?: string };
export type CompanySession = { user: CompanyUser; roomId: string; permissions: string[]; writePermissions: string[]; roleLabel: string };
export type DemoAccount = { email: string; name: string; password: string; role: CompanyRole; roleLabel: string };
export type CompanySimulationImpact = {
  nodes: Array<{ id: string; name: string; status: "online" | "degraded" | "offline" | "maintenance" | "compromised"; simulatedLoad: number; availability: number }>;
  incidents: Array<{ id: string; title: string; severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; nodeId: string; createdAt: number }>;
  lastSimulation: null | {
    eventId: string; turn: number; coreHits: number; pieceCounts: Record<string, number>;
    attackEvents: Array<{ side: "Attacker" | "Defender"; sourcePiece?: string; outcome?: string; targetPiece?: string; destroyedPiece?: string; barrierPiece?: string }>;
  };
};
const apiRoot = "/company-api";

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiRoot}${path}`, { ...init, credentials: "same-origin", headers: { "Content-Type": "application/json", ...(init.headers ?? {}) } });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) throw new Error(data?.error ?? `通信に失敗しました（${response.status}）`);
  return data as T;
}

export function loadCompanySession(roomId: string) { return requestJson<CompanySession>(`/auth/session?roomId=${encodeURIComponent(roomId.toUpperCase())}`); }
export function authStatus(roomId: string) { return requestJson<{ available: boolean }>(`/auth/bootstrap?roomId=${encodeURIComponent(roomId.toUpperCase())}`); }
export function loadDemoAccounts(roomId: string) { return requestJson<{ enabled: boolean; accounts: DemoAccount[] }>(`/auth/demo-accounts?roomId=${encodeURIComponent(roomId.toUpperCase())}`); }
export function loginCompany(roomId: string, email: string, password: string) { return requestJson<CompanySession>("/auth/login", { method: "POST", body: JSON.stringify({ roomId: roomId.toUpperCase(), email, password }) }); }
export function bootstrapCompany(roomId: string, email: string, name: string, password: string, setupKey: string) { return requestJson<CompanySession>("/auth/bootstrap", { method: "POST", body: JSON.stringify({ roomId: roomId.toUpperCase(), email, name, password, setupKey }) }); }
export function logoutCompany() { return requestJson<{ ok: boolean }>("/auth/logout", { method: "POST" }); }

export async function businessApi<T>(roomId: string, resource: string, options: { method?: string; id?: string; action?: string; query?: Record<string, string>; body?: Record<string, unknown> } = {}): Promise<T> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) if (value) params.set(key, value);
  const tail = `${resource}${options.id ? `/${encodeURIComponent(options.id)}` : ""}${options.action ? `/${options.action}` : ""}`;
  return requestJson(`/rooms/${encodeURIComponent(roomId.toUpperCase())}/admin/${tail}${params.size ? `?${params}` : ""}`, {
    method: options.method ?? "GET",
    body: options.method && options.method !== "GET" ? JSON.stringify(options.body ?? {}) : undefined,
  });
}

export function loadSimulationImpact(roomId: string) {
  return businessApi<CompanySimulationImpact>(roomId, "simulation");
}

export type StaffAccount = { id: string; email: string; display_name: string; role: CompanyRole; status: string; created_at: string };
export function listStaff(roomId: string) { return requestJson<{ items: StaffAccount[] }>(`/rooms/${encodeURIComponent(roomId.toUpperCase())}/users`); }
export function createStaff(roomId: string, body: { display_name: string; email: string; password: string; role: CompanyRole }) { return requestJson(`/rooms/${encodeURIComponent(roomId.toUpperCase())}/users`, { method: "POST", body: JSON.stringify(body) }); }
export function updateStaff(roomId: string, id: string, body: Partial<{ role: CompanyRole; status: string; password: string }>) { return requestJson(`/rooms/${encodeURIComponent(roomId.toUpperCase())}/users/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }); }
