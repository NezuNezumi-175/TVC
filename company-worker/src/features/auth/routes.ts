import { Hono } from "hono";
import type { Context } from "hono";
import type { CompanyEnv } from "../../env";
import { requireCompanyOwner, requireCompanySession, type AuthenticatedCompanyContext } from "../../middleware/require-company-session";
import { handleAuth, handleUserAdmin } from "./service";

export const authRoutes = new Hono<{ Bindings: CompanyEnv }>();

authRoutes.all("/auth/*", (c) => handleAuth(c.req.raw, c.env));

authRoutes.use("/rooms/:roomId/users", requireCompanySession, requireCompanyOwner);
authRoutes.use("/rooms/:roomId/users/*", requireCompanySession, requireCompanyOwner);

const usersHandler = async (c: Context<AuthenticatedCompanyContext>) => {
  const roomId = (c.req.param("roomId") ?? "").toUpperCase();
  return handleUserAdmin(c.req.raw, c.env, c.get("companySession"), roomId);
};

authRoutes.all("/rooms/:roomId/users", usersHandler);
authRoutes.all("/rooms/:roomId/users/*", usersHandler);
