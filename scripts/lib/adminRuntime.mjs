import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import net from "node:net";
import { platform } from "node:os";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { REPO_ROOT, loadAdminEnv } from "./adminEnv.mjs";

const execFileAsync = promisify(execFile);

export function canListen(port, host = "127.0.0.1") {
  return new Promise((resolvePromise) => {
    const server = net.createServer();
    server.once("error", () => resolvePromise(false));
    server.once("listening", () => {
      server.close(() => resolvePromise(true));
    });
    server.listen(port, host);
  });
}

export function allocateEphemeralPort(host = "127.0.0.1") {
  return new Promise((resolvePromise, rejectPromise) => {
    const server = net.createServer();
    server.once("error", rejectPromise);
    server.listen(0, host, () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => rejectPromise(new Error("Could not allocate local port")));
        return;
      }
      server.close(() => resolvePromise(address.port));
    });
  });
}

export async function pickFreePort(preferred) {
  if (await canListen(preferred)) {
    return preferred;
  }
  return allocateEphemeralPort();
}

/** Wait until a local TCP port accepts connections or `child` exits early. */
export function waitForTcp(port, child, label, timeoutMs = 25_000) {
  const started = Date.now();
  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false;
    const fail = (err) => {
      if (!settled) {
        settled = true;
        rejectPromise(err);
      }
    };
    const onExit = (code, signal) => {
      fail(new Error(`${label} exited early (code=${code}, signal=${signal})`));
    };
    child?.once("exit", onExit);

    const probe = () => {
      if (settled) return;
      const socket = net.connect({ host: "127.0.0.1", port });
      socket.once("connect", () => {
        socket.destroy();
        child?.off("exit", onExit);
        if (!settled) {
          settled = true;
          resolvePromise();
        }
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() - started >= timeoutMs) {
          child?.off("exit", onExit);
          fail(new Error(`Timed out waiting for ${label} on 127.0.0.1:${port}`));
          return;
        }
        setTimeout(probe, 150);
      });
    };
    probe();
  });
}

const WAKE_TIMEOUT_MS = 60_000;
const KEEP_AWAKE_INTERVAL_MS = 30_000;

/**
 * Start a Fly app that sleeps when idle, and keep it up until the returned
 * function is called. `fly proxy` does neither: the tunnel bypasses Fly's edge,
 * which starts a machine and stops it when it sees no request.
 */
export async function keepFlyAppAwake(flyApp) {
  const ping = async (timeoutMs) => {
    const response = await fetch(`https://${flyApp}.fly.dev/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.arrayBuffer();
    if (!response.ok) {
      throw new Error(`${flyApp} answered ${response.status} to its health check`);
    }
  };
  await ping(WAKE_TIMEOUT_MS);
  const timer = setInterval(() => {
    ping(KEEP_AWAKE_INTERVAL_MS).catch((error) => {
      console.error(`[admin] Could not keep ${flyApp} awake: ${error.message}`);
    });
  }, KEEP_AWAKE_INTERVAL_MS);
  return () => clearInterval(timer);
}

export function signalChild(child, signal) {
  if (!child?.pid || child.killed) return;
  if (platform() !== "win32") {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {
      // Fall back to direct child signal if not a process group leader.
    }
  }
  child.kill(signal);
}

export function openBrowser(url) {
  const opener =
    platform() === "darwin"
      ? ["open", [url]]
      : platform() === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  const child = spawn(opener[0], opener[1], { stdio: "ignore", detached: true });
  child.on("error", () => {
    // Non-fatal in headless environments; the URL is printed to stdout.
  });
  child.unref();
}

export async function ensureAdminDependencies() {
  if (existsSync(resolve(REPO_ROOT, "admin/node_modules"))) {
    return;
  }
  console.log("[admin] Installing admin UI dependencies (pnpm --dir admin install)...");
  await new Promise((resolvePromise, rejectPromise) => {
    const install = spawn("pnpm", ["--dir", "admin", "install", "--frozen-lockfile"], {
      cwd: REPO_ROOT,
      stdio: "inherit",
    });
    install.on("error", rejectPromise);
    install.on("exit", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`pnpm --dir admin install failed (code=${code})`));
    });
  });
}

export function spawnAdminVite({ adminToken, proxyTarget, uiPort, target = "local" }) {
  const vpEntry = resolve(REPO_ROOT, "admin/node_modules/vite-plus/bin/vp");
  const viteCommand = existsSync(vpEntry)
    ? { cmd: process.execPath, args: [vpEntry, "dev"], cwd: resolve(REPO_ROOT, "admin") }
    : { cmd: "pnpm", args: ["--dir", "admin", "dev"], cwd: REPO_ROOT };

  return spawn(viteCommand.cmd, viteCommand.args, {
    cwd: viteCommand.cwd,
    detached: platform() !== "win32",
    env: {
      ...process.env,
      ADMIN_TOKEN: adminToken,
      ADMIN_PROXY_TARGET: proxyTarget,
      ADMIN_UI_PORT: String(uiPort),
      VITE_ADMIN_ENV: target,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function upsertEnvVar(filePath, key, value) {
  let content = existsSync(filePath) ? await readFile(filePath, "utf8") : "";
  const pattern = new RegExp(`^${key}=.*$`, "m");
  const line = `${key}=${value}`;
  if (pattern.test(content)) {
    content = content.replace(pattern, line);
  } else {
    if (content && !content.endsWith("\n")) {
      content += "\n";
    }
    content += `${line}\n`;
  }
  await writeFile(filePath, content, "utf8");
}

async function findFirstDiscordId(dbUrl) {
  try {
    const { stdout } = await execFileAsync(
      "psql",
      [dbUrl, "-tAc", "SELECT discord_id FROM users ORDER BY created_at ASC LIMIT 1"],
      { cwd: REPO_ROOT, timeout: 5_000 },
    );
    const id = stdout.trim();
    if (id) return id;
  } catch {
    // Local psql may be absent; fall back to Docker Compose postgres container.
  }
  try {
    const { stdout } = await execFileAsync(
      "docker",
      [
        "compose",
        "exec",
        "-T",
        "postgres",
        "psql",
        "-U",
        "disblock",
        "-d",
        "disblock",
        "-tAc",
        "SELECT discord_id FROM users ORDER BY created_at ASC LIMIT 1",
      ],
      { cwd: REPO_ROOT, timeout: 5_000 },
    );
    const id = stdout.trim();
    if (id) return id;
  } catch {
    // Docker postgres may be skipped or empty.
  }
  return null;
}

/**
 * Ensure a local `ADMIN_TOKEN_LOCAL` exists and has at least one active row in
 * PostgreSQL's `admin_tokens` table, creating and persisting one into
 * `admin/.env.local` if needed.
 */
export async function ensureLocalAdminToken(baseEnv = process.env) {
  const adminEnv = await loadAdminEnv();
  const configuredToken = (adminEnv.ADMIN_TOKEN_LOCAL || adminEnv.ADMIN_TOKEN || "").trim();
  const dbUrl = (
    adminEnv.ADMIN_TOKEN_DATABASE_URL_LOCAL ||
    adminEnv.ADMIN_TOKEN_DATABASE_URL ||
    baseEnv.DATABASE_URL ||
    adminEnv.DATABASE_URL ||
    ""
  ).trim();

  if (!dbUrl) {
    return { token: configuredToken || null, source: configuredToken ? "env" : "missing-db" };
  }

  let hasActiveToken = false;
  try {
    const { stdout } = await execFileAsync(
      "cargo",
      ["run", "-q", "-p", "disblock-server", "--", "admin-token", "list"],
      {
        cwd: REPO_ROOT,
        env: { ...process.env, ADMIN_TOKEN_DATABASE_URL: dbUrl },
        timeout: 60_000,
      },
    );
    hasActiveToken = stdout.includes("| status=active |");
  } catch {
    return { token: configuredToken || null, source: configuredToken ? "env" : "cli-failed" };
  }

  if (configuredToken && hasActiveToken) {
    return { token: configuredToken, source: "existing" };
  }

  const discordId = await findFirstDiscordId(dbUrl);
  if (!discordId) {
    return { token: configuredToken || null, source: "no-users" };
  }

  const { stdout } = await execFileAsync(
    "cargo",
    [
      "run",
      "-q",
      "-p",
      "disblock-server",
      "--",
      "admin-token",
      "add",
      "--discord-id",
      discordId,
      "--label",
      "local-auto",
    ],
    {
      cwd: REPO_ROOT,
      env: { ...process.env, ADMIN_TOKEN_DATABASE_URL: dbUrl },
      timeout: 60_000,
    },
  );
  const match = /\b(disblock_adm_[A-Za-z0-9_-]+)\b/.exec(stdout);
  if (!match) {
    return { token: configuredToken || null, source: "parse-failed" };
  }

  const newToken = match[1];
  const envLocalPath = resolve(REPO_ROOT, "admin/.env.local");
  await upsertEnvVar(envLocalPath, "ADMIN_TOKEN_LOCAL", newToken);
  console.log(
    `[admin] Provisioned local admin token for Discord ID ${discordId} and saved ADMIN_TOKEN_LOCAL in admin/.env.local`,
  );
  return { token: newToken, source: "provisioned" };
}
