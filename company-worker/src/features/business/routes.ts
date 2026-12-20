import { Hono } from "hono";
import { canAccess } from "../auth/service";
import { requireCompanySession, type AuthenticatedCompanyContext } from "../../middleware/require-company-session";
import { handleBusiness } from "./service";
import type { CompanyState } from "../../../../shared/company-state";

export const businessRoutes = new Hono<AuthenticatedCompanyContext>();

businessRoutes.use("/rooms/:roomId/admin/*", requireCompanySession);
businessRoutes.all("/rooms/:roomId/admin/*", async (c) => {
  const roomId = (c.req.param("roomId") ?? "").toUpperCase();
  const session = c.get("companySession");

  const bits = new URL(c.req.url).pathname.split("/").filter(Boolean);
  const resource = bits[bits.indexOf("admin") + 1] ?? "";
  if (resource === "simulation" && c.req.method === "GET") {
    if (!canAccess(session.user.role, "dashboard", false)) return c.json({ error: "この項目を閲覧する権限がありません" }, 403);
    const id = c.env.COMPANIES.idFromName(roomId);
    const response = await c.env.COMPANIES.get(id).fetch(`https://company.internal/snapshot?roomId=${roomId}`);
    if (!response.ok) return c.json({ error: "シミュレーション状態を取得できません" }, 503);
    const state = await response.json<CompanyState>();
    return c.json({
      nodes: state.nodes.map(({ id: nodeId, name, status, simulatedLoad, availability }) => ({ id: nodeId, name, status, simulatedLoad, availability })),
      incidents: state.incidents.filter((incident) => incident.status === "OPEN"),
      lastSimulation: state.lastSimulation ? {
        eventId: state.lastSimulation.eventId,
        turn: state.lastSimulation.turn,
        coreHits: state.lastSimulation.coreHits,
        pieceCounts: state.lastSimulation.pieceCounts,
        attackEvents: state.lastSimulation.boardMap?.attackEvents ?? [],
      } : null,
    });
  }
  if (!canAccess(session.user.role, resource, c.req.method !== "GET")) {
    return c.json({ error: "この項目を操作する権限がありません" }, 403);
  }
  return handleBusiness(c.req.raw, c.env.DB, roomId, session.user.email, session.user.role);
});
