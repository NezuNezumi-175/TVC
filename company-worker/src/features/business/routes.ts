import { Hono } from "hono";
import { canAccess } from "../auth/service";
import { requireCompanySession, type AuthenticatedCompanyContext } from "../../middleware/require-company-session";
import { handleBusiness } from "./service";

export const businessRoutes = new Hono<AuthenticatedCompanyContext>();

businessRoutes.use("/rooms/:roomId/admin/*", requireCompanySession);
businessRoutes.all("/rooms/:roomId/admin/*", async (c) => {
  const roomId = (c.req.param("roomId") ?? "").toUpperCase();
  const session = c.get("companySession");

  const bits = new URL(c.req.url).pathname.split("/").filter(Boolean);
  const resource = bits[bits.indexOf("admin") + 1] ?? "";
  if (!canAccess(session.user.role, resource, c.req.method !== "GET")) {
    return c.json({ error: "この項目を操作する権限がありません" }, 403);
  }
  return handleBusiness(c.req.raw, c.env.DB, roomId, session.user.email, session.user.role);
});
