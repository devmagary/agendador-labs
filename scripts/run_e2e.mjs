import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import path from "node:path";

const PORT = Number(process.env.PLAYWRIGHT_PORT || 3105);
const HOST = "127.0.0.1";
const USE_START = process.env.CI === "true" || process.env.PLAYWRIGHT_USE_START === "1";

function waitForPort(host, port, timeoutMs = 90000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.createConnection({ host, port });
      socket.once("connect", () => {
        socket.end();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Timeout waiting for Next.js server on ${host}:${port}`));
          return;
        }
        setTimeout(attempt, 350);
      });
    };
    attempt();
  });
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
      stdio: "ignore",
    });
    return;
  }
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    try {
      child.kill("SIGTERM");
    } catch {
      // Ignore already exited processes
    }
  }
}

async function main() {
  const nextBin = path.resolve("node_modules/next/dist/bin/next");
  const playwrightBin = path.resolve("node_modules/@playwright/test/cli.js");
  const mode = USE_START ? "start" : "dev";

  const serverEnv = {
    ...process.env,
    NEXT_PUBLIC_E2E_MOCK: "true",
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "demo-api-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "demo.firebaseapp.com",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID:
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "demo-project",
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "demo.appspot.com",
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "12345",
    NEXT_PUBLIC_FIREBASE_APP_ID:
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:12345:web:12345",
    NO_PROXY: "127.0.0.1,localhost",
    no_proxy: "127.0.0.1,localhost",
  };

  console.log(`[e2e] Starting Next.js (${mode}) on http://${HOST}:${PORT}...`);
  const server = spawn(process.execPath, [nextBin, mode, "-H", HOST, "-p", String(PORT)], {
    env: serverEnv,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });

  server.stderr?.on("data", (chunk) => {
    const text = chunk.toString();
    if (!text.includes("Failed to fetch font")) {
      process.stderr.write(`[server] ${text}`);
    }
  });

  let exitCode = 1;
  try {
    await waitForPort(HOST, PORT);
    console.log("[e2e] Server ready. Running Playwright suite...");

    const extraArgs = process.argv.slice(2);
    exitCode = await new Promise((resolve) => {
      const runner = spawn(process.execPath, [playwrightBin, "test", ...extraArgs], {
        env: {
          ...serverEnv,
          PLAYWRIGHT_PORT: String(PORT),
          PLAYWRIGHT_EXTERNAL_SERVER: "1",
        },
        stdio: "inherit",
      });
      runner.on("exit", (code) => resolve(code ?? 1));
    });
  } finally {
    killProcessTree(server);
  }

  process.exit(exitCode);
}

main().catch((err) => {
  console.error("[e2e] Runner error:", err);
  process.exit(1);
});
