// Starts the Next.js app and the Python Exit Process service together so Exit Process never shows
// "Exit Process service is unavailable" during local development.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const isWindows = process.platform === "win32";
const appEnv = { ...process.env };
try {
  const source = readFileSync(path.join(root, ".env.local"), "utf8");
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && !appEnv[match[1]]) appEnv[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
} catch { /* Shell-provided environment variables remain valid. */ }
const pythonArgs = [
  "-m",
  "uvicorn",
  "--app-dir",
  "exit-service",
  "app.main:app",
  "--host",
  "127.0.0.1",
  "--port",
  process.env.EXIT_SERVICE_PORT || "8000",
];
const serviceEnv = {
  ...appEnv,
  EXIT_STORAGE_PATH: process.env.EXIT_STORAGE_PATH || path.join(root, "exit-service", "uploads"),
};

function startExitService() {
  const candidates = isWindows ? ["python", "py", "python3"] : ["python3", "python"];
  let index = 0;
  const launch = () => {
    const command = candidates[index];
    if (!command) {
      console.error("Python 3 was not found. Install Python and exit-service requirements, then restart npm run dev.");
      return null;
    }
    const args = command === "py" ? ["-3", ...pythonArgs] : pythonArgs;
    const child = spawn(command, args, { cwd: root, stdio: "inherit", env: serviceEnv });
    child.on("error", () => {
      index += 1;
      launch();
    });
    child.on("exit", (code, signal) => {
      if (code && code !== 0 && !signal) console.error(`Exit Process service stopped with code ${code}.`);
    });
    return child;
  };
  return launch();
}

const exitService = startExitService();
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
if (!existsSync(nextBin)) {
  console.error("Next.js is not installed. Run npm install first.");
  exitService?.kill();
  process.exit(1);
}
const nextPort = process.env.DEV_PORT || "3000";
const next = spawn(process.execPath, [nextBin, "dev", "--webpack", "--port", nextPort], {
  cwd: root,
  stdio: "inherit",
  env: { ...appEnv, PORT: nextPort },
});

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  try { exitService?.kill(); } catch { /* ignore */ }
  try { next.kill(); } catch { /* ignore */ }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
next.on("exit", (code) => shutdown(code ?? 0));
