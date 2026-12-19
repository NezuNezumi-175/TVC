import type { MiddlewareHandler } from "hono";
import type { CompanyEnv } from "../env";
import { getCompanySession, type CompanySession } from "../features/auth/service";

export type AuthenticatedCompanyContext = {
  Bindings: CompanyEnv;
  Variables: { companySession: CompanySession };
};

export const requireCompanySession: MiddlewareHandler<AuthenticatedCompanyContext> = async (c, next) => {
  const roomId = (c.req.param("roomId") ?? "").toUpperCase();
  const session = await getCompanySession(c.req.raw, c.env.DB, c.env.COMPANY_DEMO_ACCOUNTS === "true");
  if (!session || session.roomId !== roomId) return c.json({ error: "ログインが必要です" }, 401);
  c.set("companySession", session);
  await next();
};

export const requireCompanyOwner: MiddlewareHandler<AuthenticatedCompanyContext> = async (c, next) => {
  if (c.get("companySession").user.role !== "owner") return c.json({ error: "この操作を行う権限がありません" }, 403);
  await next();
};
