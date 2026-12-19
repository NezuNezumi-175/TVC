export type BusinessResource = "departments" | "employees" | "customers" | "contracts" | "invoices" | "assets" | "services" | "incidents";

const tokenKey = (roomId: string) => `cvc:${roomId.toUpperCase()}:token`;

export function loadPlayerToken(roomId: string): string | null {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const handoff = fragment.get("player_token");
  if (handoff) sessionStorage.setItem(tokenKey(roomId), handoff);
  if (window.location.hash.includes("player_token=")) history.replaceState(null, "", `${location.pathname}${location.search}`);
  return sessionStorage.getItem(tokenKey(roomId));
}

export async function businessApi<T>(roomId: string, playerToken: string, resource: string, options: { method?: string; id?: string; action?: string; query?: Record<string, string>; body?: Record<string, unknown> } = {}): Promise<T> {
  const params = new URLSearchParams();
  if (!options.method || options.method === "GET") params.set("token", playerToken);
  for (const [key, value] of Object.entries(options.query ?? {})) if (value) params.set(key, value);
  const tail = `${resource}${options.id ? `/${encodeURIComponent(options.id)}` : ""}${options.action ? `/${options.action}` : ""}`;
  const response = await fetch(`/api/rooms/${encodeURIComponent(roomId.toUpperCase())}/company/admin/${tail}${params.size ? `?${params}` : ""}`, {
    method: options.method ?? "GET",
    headers: { "Content-Type": "application/json" },
    body: options.method && options.method !== "GET" ? JSON.stringify({ player_token: playerToken, ...(options.body ?? {}) }) : undefined,
  });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) throw new Error(data?.error ?? `通信に失敗しました（${response.status}）`);
  return data as T;
}
