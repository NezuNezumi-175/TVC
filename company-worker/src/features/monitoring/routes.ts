import { Hono } from "hono";
import type { Context } from "hono";
import type { CompanyEnv } from "../../env";
import type { CompanyState } from "../../../../shared/company-state";

export const monitoringRoutes = new Hono<{ Bindings: CompanyEnv }>();

async function readMonitoring(c: Context<{ Bindings: CompanyEnv }>, resource?: "logs" | "incidents") {
  if (c.req.method !== "GET") return c.json({ error: "Method not allowed" }, 405);
  if (!c.env.INTERNAL_TOKEN || c.req.header("X-Company-Internal-Token") !== c.env.INTERNAL_TOKEN) return c.json({ error: "Unauthorized" }, 401);
  const roomId = (c.req.param("roomId") ?? "").toUpperCase();
  const headers = { "X-Monitoring-Internal-Token": c.env.MONITORING_INTERNAL_TOKEN };

  if (resource) {
    const path = `/internal/rooms/${roomId}/${resource}${new URL(c.req.url).search}`;
    return c.env.MONITORING.fetch(`https://monitoring.internal${path}`, { headers });
  }

  const id = c.env.COMPANIES.idFromName(roomId);
  const companyResponse = await c.env.COMPANIES.get(id).fetch(`https://company.internal/snapshot?roomId=${roomId}`);
  const company = await companyResponse.json<CompanyState>();
  const monitoringResponse = await c.env.MONITORING.fetch(`https://monitoring.internal/internal/rooms/${roomId}/summary`, { headers });
  if (!monitoringResponse.ok) return c.json({ error: "Monitoring data is unavailable", company }, 503);
  const monitoring = await monitoringResponse.json<Record<string, unknown>>();
  return c.json({ ...company, ...monitoring });
}

monitoringRoutes.get("/internal/rooms/:roomId", (c) => readMonitoring(c));
monitoringRoutes.get("/internal/rooms/:roomId/logs", (c) => readMonitoring(c, "logs"));
monitoringRoutes.get("/internal/rooms/:roomId/incidents", (c) => readMonitoring(c, "incidents"));
