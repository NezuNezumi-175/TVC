import { spawn } from "node:child_process";

const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error("この起動スクリプトは npm run dev:workers から実行してください。");
  process.exit(1);
}

const forwardedArgs = process.argv.slice(2);
const tasks = [
  { label: "Game / Company / Monitoring Workers", script: "dev:worker:group", args: forwardedArgs.length ? ["--", ...forwardedArgs] : [] },
  { label: "Game Frontend (5173)", script: "dev:frontend", url: "http://localhost:5173/" },
  { label: "Company Frontend (5174)", script: "dev:company-frontend", url: "http://127.0.0.1:5174/" },
];
const children = [];
let stopping = false;
let exitCode = 0;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  exitCode = code;
  for (const child of children) terminateTree(child);
  setTimeout(() => process.exit(exitCode), 1500).unref();
}

function terminateTree(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    killer.unref();
  } else {
    child.kill("SIGTERM");
  }
}

for (const task of tasks) {
  if (task.url && await isViteServerRunning(task.url)) {
    console.log(`[dev] ${task.label} は起動済みのため再利用します`);
    continue;
  }
  console.log(`[dev] ${task.label} を起動します`);
  const child = spawn(process.execPath, [npmCli, "run", task.script, ...(task.args ?? [])], { stdio: "inherit", windowsHide: true });
  children.push(child);
  child.once("error", (error) => {
    console.error(`[dev] ${task.label} の起動に失敗しました: ${error.message}`);
    stop(1);
  });
  child.once("exit", (code, signal) => {
    if (!stopping) {
      console.error(`[dev] ${task.label} が終了しました (${signal ?? code ?? "unknown"})`);
      stop(code && code !== 0 ? code : 1);
    }
  });
}

async function isViteServerRunning(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return false;
    const html = await response.text();
    return html.includes("/@vite/client");
  } catch {
    return false;
  }
}

process.once("SIGINT", () => stop(0));
process.once("SIGTERM", () => stop(0));
