import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const envText = await readFile(join(root, ".env"), "utf8").catch(async () =>
  readFile(join(root, "backend", ".env"), "utf8").catch(() => ""),
);
const envUrl = envText.match(/^\s*DATABASE_URL\s*=\s*(.*?)\s*$/m)?.[1]?.replace(/^(['"])(.*)\1$/, "$2");
const databaseUrl = process.env.DATABASE_URL ?? envUrl;
if (!databaseUrl) throw new Error("Set DATABASE_URL or add it to .env before migrating.");

const select = `SELECT COALESCE(json_agg(json_build_object(
  'room_id', room_id, 'host_token', host_token, 'guest_token', guest_token,
  'host_ready', host_ready, 'guest_ready', guest_ready, 'started', started,
  'host_rematch_ready', host_rematch_ready, 'guest_rematch_ready', guest_rematch_ready,
  'game_state', game_state, 'created_at', created_at::text
)), '[]'::json)::text FROM rooms;`;
const result = spawnSync("psql", ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", select], {
  cwd: root,
  env: { ...process.env, DATABASE_URL: databaseUrl },
  encoding: "utf8",
});
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`PostgreSQL export failed: ${result.stderr.trim()}`);

const rows = JSON.parse(result.stdout.trim() || "[]");
if (rows.length === 0) {
  console.log("PostgreSQL contains no rooms; D1 was not changed.");
  process.exit(0);
}
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
const statements = rows.map((room) => {
  const values = [
    quote(room.room_id), quote(room.host_token), room.guest_token == null ? "NULL" : quote(room.guest_token),
    room.host_ready ? "1" : "0", room.guest_ready ? "1" : "0", room.started ? "1" : "0",
    room.host_rematch_ready ? "1" : "0", room.guest_rematch_ready ? "1" : "0",
    room.game_state == null ? "NULL" : quote(JSON.stringify(room.game_state)), quote(room.created_at),
  ];
  return `INSERT INTO rooms(room_id,host_token,guest_token,host_ready,guest_ready,started,host_rematch_ready,guest_rematch_ready,game_state,created_at) VALUES(${values.join(",")}) ON CONFLICT(room_id) DO NOTHING;`;
});

const outputDir = join(root, ".wrangler");
await mkdir(outputDir, { recursive: true });
const sqlFile = join(outputDir, "postgres-rooms-import.sql");
try {
  const wrangler = process.platform === "win32"
    ? join(root, "node_modules", "wrangler", "bin", "wrangler.js")
    : join(root, "node_modules", "wrangler", "bin", "wrangler.js");
  for (let offset = 0; offset < statements.length; offset += 20) {
    await writeFile(sqlFile, statements.slice(offset, offset + 20).join("\n"), { mode: 0o600 });
    const imported = spawnSync(process.execPath, [wrangler, "d1", "execute", "cracker-vs-company", "--remote", "--file", sqlFile], {
      cwd: root,
      env: process.env,
      encoding: "utf8",
      stdio: "inherit",
    });
    if (imported.error) throw imported.error;
    if (imported.status !== 0) throw new Error("D1 import failed; already processed batches are safe to retry.");
  }
  console.log(`Processed ${rows.length} PostgreSQL room records. Existing D1 room IDs were left unchanged.`);
} finally {
  await rm(sqlFile, { force: true });
}
