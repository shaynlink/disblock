#!/usr/bin/env node

import { spawn } from "node:child_process";
import { platform } from "node:os";
import { REPO_ROOT, TARGET_APPS, loadAdminEnv, normalizeTarget } from "./lib/adminEnv.mjs";
import {
  ensureAdminDependencies,
  keepFlyAppAwake,
  openBrowser,
  pickFreePort,
  signalChild,
  spawnAdminVite,
  waitForTcp,
} from "./lib/adminRuntime.mjs";

const args = process.argv.slice(2);
if (args.includes("-h") || args.includes("--help")) {
  console.log(`Usage: node scripts/admin.mjs [local|staging|production]

Opens the local Disblock admin app (127.0.0.1:5174).
- local (default): proxies /admin directly to http://127.0.0.1:\${ADMIN_PORT:-8081}
- staging: starts \`fly proxy <port>:8081 -a disblock-api-staging\` over WireGuard,
  after waking the machine, which sleeps when idle
- production: starts \`fly proxy <port>:8081 -a disblock-api\` over WireGuard`);
  process.exit(0);
}

let target;
try {
  if (args.length > 1) {
    throw new Error("Expected at most one argument: local, staging, or production.");
  }
  target = normalizeTarget(args[0]);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(2);
}

const env = await loadAdminEnv();
const tokenVar = `ADMIN_TOKEN_${target.toUpperCase()}`;
const adminToken = (env[tokenVar] || env.ADMIN_TOKEN || "").trim();
if (!adminToken) {
  console.error(
    `Missing ${tokenVar} in admin/.env.local or admin/.env.\n` +
      `Create one first via:\n` +
      `  pnpm admin-token ${target} add --discord-id <YOUR_DISCORD_ID> --label <LABEL>\n` +
      `Then add ${tokenVar}=<token> to admin/.env.local (or run \`pnpm dev --admin\` for local auto-setup).`,
  );
  process.exit(1);
}

const remoteAdminPort = Number(env.ADMIN_PORT || 8081);
if (!Number.isInteger(remoteAdminPort) || remoteAdminPort <= 0) {
  console.error("ADMIN_PORT must be a positive port number.");
  process.exit(1);
}

const children = [];
let shuttingDown = false;
let stopKeepingAwake = () => {};

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  stopKeepingAwake();
  for (const child of children) {
    signalChild(child, "SIGTERM");
  }
  setTimeout(() => {
    for (const child of children) {
      signalChild(child, "SIGKILL");
    }
    process.exit(code);
  }, 1_000).unref();
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
process.on("SIGHUP", () => shutdown(0));
process.on("exit", () => {
  for (const child of children) {
    signalChild(child, "SIGTERM");
  }
});

try {
  await ensureAdminDependencies();

  let proxyPort = remoteAdminPort;
  const flyApp = TARGET_APPS[target];
  if (flyApp) {
    if (target === "staging") {
      console.log(`[admin] Waking ${flyApp}…`);
      stopKeepingAwake = await keepFlyAppAwake(flyApp);
    }
    proxyPort = await pickFreePort(remoteAdminPort);
    console.log(
      `[admin] Opening WireGuard tunnel: fly proxy ${proxyPort}:${remoteAdminPort} -a ${flyApp}`,
    );
    const proxy = spawn("fly", ["proxy", `${proxyPort}:${remoteAdminPort}`, "-a", flyApp], {
      cwd: REPO_ROOT,
      detached: platform() !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(proxy);
    proxy.stdout.on("data", (chunk) => process.stdout.write(`[fly-proxy] ${chunk}`));
    proxy.stderr.on("data", (chunk) => process.stderr.write(`[fly-proxy] ${chunk}`));
    proxy.on("error", (error) => {
      console.error(`[fly-proxy] ${error.message}`);
      shutdown(1);
    });
    proxy.on("exit", (code) => {
      if (!shuttingDown) {
        console.error(`[fly-proxy] tunnel closed unexpectedly (code=${code})`);
        shutdown(code ?? 1);
      }
    });
    await waitForTcp(proxyPort, proxy, "fly proxy");
  } else {
    console.log(`[admin] Targeting local dev server at http://127.0.0.1:${proxyPort}`);
  }

  const uiPort = await pickFreePort(Number(env.ADMIN_UI_PORT || 5174));
  const vite = spawnAdminVite({
    adminToken,
    proxyTarget: `http://127.0.0.1:${proxyPort}`,
    uiPort,
    target,
  });
  children.push(vite);
  vite.stdout.on("data", (chunk) => process.stdout.write(`[admin-ui] ${chunk}`));
  vite.stderr.on("data", (chunk) => process.stderr.write(`[admin-ui] ${chunk}`));
  vite.on("error", (error) => {
    console.error(`[admin-ui] ${error.message}`);
    shutdown(1);
  });
  vite.on("exit", (code) => {
    if (!shuttingDown) {
      shutdown(code ?? 0);
    }
  });

  await waitForTcp(uiPort, vite, "admin Vite server", 60_000);
  const url = `http://127.0.0.1:${uiPort}`;
  console.log(`[admin] Ready (${target}): ${url}`);
  openBrowser(url);
} catch (error) {
  console.error(`[admin] ${error instanceof Error ? error.message : String(error)}`);
  shutdown(1);
}
