const SESSION_COOKIE = "company_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;
const roles = ["owner", "hr", "finance", "sales", "operations", "auditor"] as const;
export type CompanyRole = typeof roles[number];
export type CompanyUser = { id: string; email: string; display_name: string; role: CompanyRole; status: string };
export type CompanySession = { roomId: string; user: CompanyUser };
type AuthEnv = { DB: D1Database; COMPANY_BOOTSTRAP_KEY?: string; COMPANY_DEMO_ACCOUNTS?: string };

const roleAccess: Record<CompanyRole, { read: string[]; write: string[] }> = {
  owner: { read: ["*"], write: ["*"] },
  hr: { read: ["dashboard", "company", "departments", "employees"], write: ["company", "departments", "employees"] },
  finance: { read: ["dashboard", "customers", "contracts", "invoices"], write: ["contracts", "invoices"] },
  sales: { read: ["dashboard", "customers", "contracts"], write: ["customers", "contracts"] },
  operations: { read: ["dashboard", "assets", "services", "incidents"], write: ["assets", "services", "incidents"] },
  auditor: { read: ["dashboard", "company", "departments", "employees", "customers", "contracts", "invoices", "assets", "services", "incidents", "audit"], write: [] },
};
const businessSections = ["dashboard", "company", "departments", "employees", "customers", "contracts", "invoices", "assets", "services", "incidents", "audit"];
export const roleLabels: Record<CompanyRole, string> = { owner: "管理者", hr: "人事", finance: "経理", sales: "営業", operations: "運用", auditor: "監査" };
const demoAccounts: { email: string; name: string; password: string; role: CompanyRole }[] = [
  { email: "owner@northstar.demo", name: "賀馬 守（情報システム課長）", password: "Northstar-Owner-2026!", role: "owner" },
  { email: "yamada.hr@northstar.demo", name: "山田 花子", password: "Northstar-HR-2026!", role: "hr" },
  { email: "sato.finance@northstar.demo", name: "佐藤 健", password: "Northstar-Finance-2026!", role: "finance" },
  { email: "suzuki.sales@northstar.demo", name: "鈴木 美咲", password: "Northstar-Sales-2026!", role: "sales" },
  { email: "tanaka.ops@northstar.demo", name: "斜畜 三啓（セキュリティ運用）", password: "Northstar-Ops-2026!", role: "operations" },
  { email: "ito.audit@northstar.demo", name: "伊藤 直子", password: "Northstar-Audit-2026!", role: "auditor" },
];
export function canAccess(role: CompanyRole, resource: string, write = false) {
  const list = roleAccess[role]?.[write ? "write" : "read"] ?? [];
  return list.includes("*") || list.includes(resource);
}
export function visibleSections(role: CompanyRole) { const sections = roleAccess[role]?.read ?? []; return sections.includes("*") ? businessSections : sections; }
export function writableSections(role: CompanyRole) { const sections = roleAccess[role]?.write ?? []; return sections.includes("*") ? businessSections : sections; }
const json = (body: unknown, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers });
const roomPattern = /^[A-Z0-9]{6}$/;
function normalizeEmail(value: unknown) { return typeof value === "string" ? value.trim().toLowerCase() : ""; }
function validPassword(value: unknown): value is string { return typeof value === "string" && value.length >= 12 && value.length <= 128; }
function validRoom(value: unknown): value is string { return typeof value === "string" && roomPattern.test(value.toUpperCase()); }
function cookieValue(request: Request) { return request.headers.get("Cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1) ?? ""; }
async function digest(value: string) { const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)); return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join(""); }
async function passwordHash(password: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: Uint8Array.from(salt).buffer as ArrayBuffer, iterations: 310_000, hash: "SHA-256" }, material, 256);
  return `pbkdf2-sha256$310000$${btoa(String.fromCharCode(...salt))}$${btoa(String.fromCharCode(...new Uint8Array(derived)))}`;
}
async function verifyPassword(password: string, saved: string) {
  const [algorithm, iterations, encodedSalt, encodedHash] = saved.split("$");
  if (algorithm !== "pbkdf2-sha256" || Number(iterations) !== 310_000 || !encodedSalt || !encodedHash) return false;
  const salt = Uint8Array.from(atob(encodedSalt), (char) => char.charCodeAt(0));
  const candidate = await passwordHash(password, salt);
  return candidate === saved;
}
function randomToken() { const bytes = crypto.getRandomValues(new Uint8Array(32)); return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""); }
function isSameOrigin(request: Request) {
  const expectedOrigin = request.headers.get("X-Company-Forwarded-Origin") ?? new URL(request.url).origin;
  return request.headers.get("Origin") === expectedOrigin;
}
function sessionCookie(token: string) { return `${SESSION_COOKIE}=${token}; Path=/company-api/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=Strict`; }
function clearCookie() { return `${SESSION_COOKIE}=; Path=/company-api/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`; }

export async function getCompanySession(request: Request, db: D1Database, demoEnabled = false): Promise<CompanySession | null> {
  const token = cookieValue(request);
  if (!token) return null;
  const row = await db.prepare("SELECT s.room_id,u.id,u.email,u.display_name,u.role,u.status FROM company_portal_sessions s JOIN company_portal_users u ON u.room_id=s.room_id AND u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND (u.status='ACTIVE' OR (?=1 AND u.status='DEMO'))").bind(await digest(token), Math.floor(Date.now() / 1000), demoEnabled ? 1 : 0).first<CompanyUser & { room_id: string }>();
  return row ? { roomId: row.room_id, user: { id: row.id, email: row.email, display_name: row.display_name, role: row.role, status: row.status } } : null;
}

export async function handleAuth(request: Request, env: AuthEnv): Promise<Response> {
  const url = new URL(request.url), route = url.pathname.replace(/^\/company-api\/auth\/?/, "");
  if (request.method === "POST" && !isSameOrigin(request)) return json({ error: "リクエスト元を確認できません" }, 403);
  if (route === "demo-accounts" && request.method === "GET") {
    const roomId = (url.searchParams.get("roomId") ?? "").toUpperCase();
    if (!validRoom(roomId)) return json({ error: "Room IDが正しくありません" }, 400);
    if (env.COMPANY_DEMO_ACCOUNTS !== "true") return json({ enabled: false, accounts: [] });
    for (const account of demoAccounts) {
      const existing = await env.DB.prepare("SELECT id FROM company_portal_users WHERE room_id=? AND email=?").bind(roomId, account.email).first();
      const timestamp = new Date().toISOString();
      if (existing) {
        await env.DB.prepare("UPDATE company_portal_users SET display_name=? WHERE room_id=? AND email=? AND status='DEMO'").bind(account.name, roomId, account.email).run();
        continue;
      }
      await env.DB.prepare("INSERT INTO company_portal_users (room_id,id,email,display_name,password_hash,role,status,created_at,updated_at) VALUES (?,?,?,?,?,?,'DEMO',?,?)").bind(roomId, crypto.randomUUID(), account.email, account.name, "demo-account", account.role, timestamp, timestamp).run();
    }
    const activeDemoUsers = await env.DB.prepare("SELECT email FROM company_portal_users WHERE room_id=? AND status='DEMO'").bind(roomId).all<{ email: string }>();
    const availableEmails = new Set(activeDemoUsers.results.map(({ email }) => email));
    return json({ enabled: true, accounts: demoAccounts.filter((account) => availableEmails.has(account.email)).map(({ email, name, password, role }) => ({ email, name, password, role, roleLabel: roleLabels[role] })) });
  }
  if (route === "bootstrap" && request.method === "GET") {
    const roomId = (url.searchParams.get("roomId") ?? "").toUpperCase();
    if (!validRoom(roomId)) return json({ error: "Room IDが正しくありません" }, 400);
    return json({ available: !!env.COMPANY_BOOTSTRAP_KEY && !await env.DB.prepare("SELECT 1 FROM company_portal_users WHERE room_id=? LIMIT 1").bind(roomId).first() });
  }
  if (route === "bootstrap" && request.method === "POST") {
    if (!env.COMPANY_BOOTSTRAP_KEY) return json({ error: "初期設定キーがWorkerに設定されていません" }, 503);
    const body = await request.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
    const roomId = String(body.roomId ?? "").toUpperCase(), email = normalizeEmail(body.email), name = typeof body.name === "string" ? body.name.trim() : "";
    if (body.setupKey !== env.COMPANY_BOOTSTRAP_KEY) return json({ error: "初期設定キーが正しくありません" }, 401);
    if (!validRoom(roomId) || !email.includes("@") || !name || !validPassword(body.password)) return json({ error: "ルーム、メール、氏名、12文字以上のパスワードを入力してください" }, 400);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM company_portal_users WHERE room_id=?").bind(roomId).first<{ n: number }>();
    if (count?.n) return json({ error: "このルームは初期設定済みです" }, 409);
    return createUserAndSession(env.DB, roomId, email, name, body.password, "owner");
  }
  if (route === "login" && request.method === "POST") {
    const body = await request.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({})), roomId = String(body.roomId ?? "").toUpperCase(), email = normalizeEmail(body.email);
    if (!validRoom(roomId) || !email || typeof body.password !== "string") return json({ error: "ルーム、メール、パスワードを確認してください" }, 400);
    const demoEnabled = env.COMPANY_DEMO_ACCOUNTS === "true";
    const user = await env.DB.prepare("SELECT * FROM company_portal_users WHERE room_id=? AND email=? AND (status='ACTIVE' OR (?=1 AND status='DEMO'))").bind(roomId, email, demoEnabled ? 1 : 0).first<CompanyUser & { password_hash: string }>();
    const validDemoPassword = user?.status === "DEMO" && demoEnabled && demoAccounts.some((account) => account.email === user.email && account.password === body.password);
    if (!user || !(validDemoPassword || user.status !== "DEMO" && await verifyPassword(body.password, user.password_hash))) return json({ error: "メールアドレスまたはパスワードが正しくありません" }, 401);
    return issueSession(env.DB, roomId, user, 200);
  }
  if (route === "session" && request.method === "GET") {
    const session = await getCompanySession(request, env.DB, env.COMPANY_DEMO_ACCOUNTS === "true");
    if (!session || session.roomId !== (url.searchParams.get("roomId") ?? "").toUpperCase()) return json({ error: "ログインが必要です" }, 401);
    return json({ user: session.user, roomId: session.roomId, permissions: visibleSections(session.user.role), writePermissions: writableSections(session.user.role), roleLabel: roleLabels[session.user.role] });
  }
  if (route === "logout" && request.method === "POST") {
    const token = cookieValue(request);
    if (token) await env.DB.prepare("DELETE FROM company_portal_sessions WHERE token_hash=?").bind(await digest(token)).run();
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
  }
  return json({ error: "Not found" }, 404);
}

async function issueSession(db: D1Database, roomId: string, user: CompanyUser, status: number) {
  const token = randomToken(), expires = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  await db.prepare("INSERT INTO company_portal_sessions (token_hash,room_id,user_id,expires_at,created_at) VALUES (?,?,?,?,?)").bind(await digest(token), roomId, user.id, expires, new Date().toISOString()).run();
  return json({ user: { id: user.id, email: user.email, display_name: user.display_name, role: user.role }, roomId, permissions: visibleSections(user.role), writePermissions: writableSections(user.role), roleLabel: roleLabels[user.role] }, status, { "Set-Cookie": sessionCookie(token) });
}
async function createUserAndSession(db: D1Database, roomId: string, email: string, name: string, password: string, role: CompanyRole, startSession = true) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), id = crypto.randomUUID(), hash = await passwordHash(password, salt), timestamp = new Date().toISOString();
  try { await db.prepare("INSERT INTO company_portal_users (room_id,id,email,display_name,password_hash,role,status,created_at,updated_at) VALUES (?,?,?,?,?,?,'ACTIVE',?,?)").bind(roomId, id, email, name, hash, role, timestamp, timestamp).run(); }
  catch { return json({ error: "このメールアドレスは既に登録されています" }, 409); }
  const user = { id, email, display_name: name, role, status: "ACTIVE" };
  return startSession ? issueSession(db, roomId, user, 201) : json({ user: { id, email, display_name: name, role } }, 201);
}

export async function handleUserAdmin(request: Request, env: AuthEnv, session: CompanySession, roomId: string) {
  if (session.roomId !== roomId || session.user.role !== "owner") return json({ error: "この操作を行う権限がありません" }, 403);
  const url = new URL(request.url), bits = url.pathname.split("/").filter(Boolean), userId = bits.at(-1) === "users" ? "" : bits.at(-1)!;
  if (request.method === "GET" && !userId) {
    const results = await env.DB.prepare("SELECT id,email,display_name,role,status,created_at FROM company_portal_users WHERE room_id=? AND status!='DEMO' ORDER BY created_at").bind(roomId).all();
    return json({ items: results.results });
  }
  if (request.method === "POST" && !userId) {
    const body = await request.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({})), email = normalizeEmail(body.email), name = typeof body.display_name === "string" ? body.display_name.trim() : "";
    if (!email.includes("@") || !name || !validPassword(body.password) || !roles.includes(body.role as CompanyRole)) return json({ error: "氏名、メール、12文字以上のパスワード、権限を入力してください" }, 400);
    return createUserAndSession(env.DB, roomId, email, name, body.password, body.role as CompanyRole, false);
  }
  if (request.method === "PATCH" && userId) {
    if (userId === session.user.id) return json({ error: "自分自身のアカウントはここから変更できません" }, 400);
    const body = await request.json<Record<string, unknown>>().catch((): Record<string, unknown> => ({}));
    if (body.role !== undefined && !roles.includes(body.role as CompanyRole)) return json({ error: "権限が正しくありません" }, 400);
    if (body.status !== undefined && !["ACTIVE", "DISABLED"].includes(String(body.status))) return json({ error: "状態が正しくありません" }, 400);
    if (body.password !== undefined && !validPassword(body.password)) return json({ error: "パスワードは12文字以上で入力してください" }, 400);
    const fields: string[] = [], values: unknown[] = [];
    if (body.role !== undefined) { fields.push("role=?"); values.push(body.role); }
    if (body.status !== undefined) { fields.push("status=?"); values.push(body.status); }
    if (typeof body.password === "string") { fields.push("password_hash=?"); values.push(await passwordHash(body.password, crypto.getRandomValues(new Uint8Array(16)))); }
    if (!fields.length) return json({ error: "更新項目がありません" }, 400);
    values.push(new Date().toISOString(), roomId, userId);
    const result = await env.DB.prepare(`UPDATE company_portal_users SET ${fields.join(",")},updated_at=? WHERE room_id=? AND id=?`).bind(...values).run();
    if (!result.meta.changes) return json({ error: "アカウントが見つかりません" }, 404);
    if (body.status === "DISABLED" || body.password !== undefined) await env.DB.prepare("DELETE FROM company_portal_sessions WHERE room_id=? AND user_id=?").bind(roomId, userId).run();
    return json({ ok: true });
  }
  return json({ error: "Not found" }, 404);
}
