import { Hono, type Context } from "hono";
import type { CompanyEnv } from "./env";
import { authRoutes } from "./features/auth/routes";
import { businessRoutes } from "./features/business/routes";
import { monitoringRoutes } from "./features/monitoring/routes";

const app = new Hono<{ Bindings: CompanyEnv }>();

app.use("/company-api/*", async (c, next) => {
  if (!c.env.INTERNAL_TOKEN || c.req.header("X-Company-Internal-Token") !== c.env.INTERNAL_TOKEN) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  if (c.req.method !== "GET" && c.req.method !== "HEAD" && c.req.header("Origin") !== c.req.header("X-Company-Forwarded-Origin")) {
    return c.json({ error: "リクエスト元を確認できません" }, 403);
  }
  await next();
});

app.route("/company-api", authRoutes);
app.route("/company-api", businessRoutes);
app.route("/", monitoringRoutes);

app.all("/internal/rooms/:roomId/admin", async (c) => {
  if (!c.env.INTERNAL_TOKEN || c.req.header("X-Company-Internal-Token") !== c.env.INTERNAL_TOKEN) return c.json({ error: "Unauthorized" }, 401);
  return c.json({ error: "Company portal sign-in is required" }, 403);
});
app.all("/internal/rooms/:roomId/admin/*", async (c) => {
  if (!c.env.INTERNAL_TOKEN || c.req.header("X-Company-Internal-Token") !== c.env.INTERNAL_TOKEN) return c.json({ error: "Unauthorized" }, 401);
  return c.json({ error: "Company portal sign-in is required" }, 403);
});

const serveCompanyApp = (c: Context<{ Bindings: CompanyEnv }>) => {
  const path = new URL(c.req.url).pathname.replace(/^\/rooms\/[A-Z0-9]{6}\/virtual_company(?=\/|$)/i, "") || "/";
  return c.env.ASSETS.fetch(new Request(new URL(path, c.req.url), c.req.raw)).then((response) => {
    // The SPA document points to content-hashed bundles. Keep HTML fresh after a Worker deploy
    // while allowing the immutable, content-hashed assets themselves to use normal caching.
    if (path !== "/" && /\.[a-z0-9]+$/i.test(path)) return response;
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  });
};
app.all("/rooms/:roomId/virtual_company", serveCompanyApp);
app.all("/rooms/:roomId/virtual_company/*", serveCompanyApp);

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((error, c) => {
  console.error("company.request.failed", error);
  return c.json({ error: "Internal server error" }, 500);
});

export default app;
