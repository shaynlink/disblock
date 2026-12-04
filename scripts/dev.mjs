#!/usr/bin/env node

import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { arch, platform } from "node:os";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const reportPath = resolve(root, ".dev/disblock-dev.jsonl");
const profileDir = resolve(root, ".dev/profiles");
const args = new Set(process.argv.slice(2));
const profileEnabled = args.has("--profile");
const noDocker = args.has("--no-docker");
const noMigrate = args.has("--no-migrate");
const noTunnel = args.has("--no-tunnel");
const verbose = args.has("--verbose");
const reportIntervalMs = 5_000;
const profileIntervalMs = 60_000;

if (args.has("--help") || args.has("-h")) {
  console.log(`Usage: pnpm dev [options]

Launches the complete local Disblock stack with frontend HMR and Rust restart-on-save.

Options:
  --profile       Write LLM-friendly JSONL metrics and periodic native CPU samples.
  --verbose       Include watcher diagnostics and pass verbose logging to the API.
  --no-docker     Do not start the local Postgres container.
  --no-migrate    Do not apply database migrations before launching the API.
  --no-tunnel     Do not start the configured Cloudflare tunnel.
  -h, --help      Show this help.

The report is written to .dev/disblock-dev.jsonl and is never committed.`);
  process.exit(0);
}

for (const arg of args) {
  if (!new Set(["--profile", "--verbose", "--no-docker", "--no-migrate", "--no-tunnel"]).has(arg)) {
    console.error(`Unknown option: ${arg}`);
    process.exit(2);
  }
}

if (!existsSync(resolve(root, ".env"))) {
  console.error("Missing .env. Copy .env.example to .env and configure Discord credentials first.");
  process.exit(1);
}

await loadEnv(resolve(root, ".env"));
process.env.RUST_BACKTRACE ??= "1";
process.env.RUST_LOG ??= verbose
  ? "trace,disblock_server=trace,tower_http=debug"
  : "debug,disblock_server=debug";
if (profileEnabled) {
  // Frame pointers make macOS `sample` and Linux profilers considerably more useful.
  process.env.RUSTFLAGS = mergeRustFlags(process.env.RUSTFLAGS, "-C force-frame-pointers=yes");
}

await mkdir(dirname(reportPath), { recursive: true });
await mkdir(profileDir, { recursive: true });

const children = new Map();
let shuttingDown = false;
let previousNetwork = new Map();

function event(kind, fields = {}) {
  const entry = { timestamp: new Date().toISOString(), kind, ...fields };
  if (profileEnabled) {
    void appendFile(reportPath, `${JSON.stringify(entry)}\n`);
  }
  if (verbose || kind !== "metrics") {
    console.log(`[dev] ${kind}`, JSON.stringify(fields));
  }
}

function start(name, command, commandArgs, extraEnv = {}) {
  const child = spawn(command, commandArgs, {
    cwd: root,
    env: { ...process.env, ...extraEnv },
    stdio: ["inherit", "pipe", "pipe"],
  });
  children.set(name, child);
  event("process_started", { name, pid: child.pid, command: [command, ...commandArgs] });

  for (const [stream, output] of [
    [child.stdout, process.stdout],
    [child.stderr, process.stderr],
  ]) {
    let remainder = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      remainder += chunk;
      const lines = remainder.split(/\r?\n/);
      remainder = lines.pop() ?? "";
      for (const line of lines) {
        if (!line) continue;
        output.write(`[${name}] ${line}\n`);
        if (profileEnabled) event("log", { name, line });
      }
    });
  }

  child.on("exit", (code, signal) => {
    event("process_exited", { name, code, signal });
    if (!shuttingDown && name === "web") {
      shutdown(code ?? 1);
    }
  });
  child.on("error", (error) => event("process_error", { name, message: error.message }));
  return child;
}

async function command(command, commandArgs) {
  event("command_started", { command: [command, ...commandArgs] });
  try {
    const { stdout, stderr } = await execFileAsync(command, commandArgs, {
      cwd: root,
      env: process.env,
    });
    if (stdout.trim()) process.stdout.write(stdout);
    if (stderr.trim()) process.stderr.write(stderr);
    event("command_finished", { command: [command, ...commandArgs] });
  } catch (error) {
    event("command_failed", {
      command: [command, ...commandArgs],
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

async function loadEnv(path) {
  const contents = await readFile(path, "utf8");
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, "$2");
    process.env[match[1]] = value;
  }
}

function mergeRustFlags(current, next) {
  return current?.includes(next) ? current : [current, next].filter(Boolean).join(" ");
}

async function processTree(rootPids) {
  const { stdout } = await execFileAsync("ps", ["-axo", "pid=,ppid=,%cpu=,rss=,comm="]);
  const rows = stdout
    .split("\n")
    .map((line) => /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(line))
    .filter(Boolean)
    .map((match) => ({
      pid: Number(match[1]),
      parentPid: Number(match[2]),
      cpuPercent: Number(match[3]),
      rssKiB: Number(match[4]),
      command: match[5],
    }));
  const byParent = new Map();
  for (const row of rows) {
    const descendants = byParent.get(row.parentPid) ?? [];
    descendants.push(row);
    byParent.set(row.parentPid, descendants);
  }
  const found = [];
  const visit = (pid) => {
    for (const child of byParent.get(pid) ?? []) {
      found.push(child);
      visit(child.pid);
    }
  };
  for (const pid of rootPids) {
    const rootRow = rows.find((row) => row.pid === pid);
    if (rootRow) found.push(rootRow);
    visit(pid);
  }
  return found;
}

async function networkUsage(pids) {
  if (platform() !== "darwin" || pids.length === 0) return null;
  try {
    const args = ["-P", "-x", "-n", "-L", "1"];
    for (const pid of pids) args.push("-p", String(pid));
    const { stdout } = await execFileAsync("nettop", args, { timeout: 5_000 });
    const [header, ...rows] = stdout.trim().split("\n");
    const columns = header.split(",");
    const received = columns.indexOf("bytes_in");
    const sent = columns.indexOf("bytes_out");
    if (received < 0 || sent < 0) return null;
    return rows.reduce(
      (totals, row) => {
        const values = row.split(",");
        totals.receivedBytes += Number(values[received]) || 0;
        totals.sentBytes += Number(values[sent]) || 0;
        return totals;
      },
      { receivedBytes: 0, sentBytes: 0 },
    );
  } catch (error) {
    return { unavailable: error instanceof Error ? error.message : String(error) };
  }
}

async function gpuUsage() {
  if (platform() === "darwin") {
    try {
      const { stdout } = await execFileAsync("ioreg", ["-r", "-c", "IOAccelerator", "-d", "3"]);
      const stats = /"PerformanceStatistics" = \{([^}]+)\}/.exec(stdout)?.[1] ?? "";
      const value = (name) => Number(new RegExp(`"${name}"=(\\d+)`).exec(stats)?.[1]);
      const rendererPercent = value("Renderer Utilization %");
      const devicePercent = value("Device Utilization %");
      return {
        scope: "system",
        rendererPercent: Number.isFinite(rendererPercent) ? rendererPercent : null,
        devicePercent: Number.isFinite(devicePercent) ? devicePercent : null,
      };
    } catch (error) {
      return { unavailable: error instanceof Error ? error.message : String(error) };
    }
  }
  try {
    const { stdout } = await execFileAsync("nvidia-smi", [
      "--query-gpu=utilization.gpu,memory.used,memory.total",
      "--format=csv,noheader,nounits",
    ]);
    const [utilization, memoryUsedMiB, memoryTotalMiB] = stdout.trim().split(",").map(Number);
    return { scope: "system", utilizationPercent: utilization, memoryUsedMiB, memoryTotalMiB };
  } catch {
    return { unavailable: "No supported GPU reporter found (Apple ioreg or nvidia-smi)." };
  }
}

async function metrics() {
  try {
    const services = {};
    for (const [name, child] of children) {
      if (!child.pid) continue;
      const processes = await processTree([child.pid]);
      const network = await networkUsage(processes.map((process) => process.pid));
      const previous = previousNetwork.get(name);
      previousNetwork.set(name, network);
      services[name] = {
        pids: processes.map((process) => process.pid),
        cpuPercent: Number(processes.reduce((total, process) => total + process.cpuPercent, 0).toFixed(2)),
        memoryMiB: Number((processes.reduce((total, process) => total + process.rssKiB, 0) / 1024).toFixed(2)),
        processes: processes.map(({ pid, cpuPercent, rssKiB, command }) => ({
          pid,
          cpuPercent,
          memoryMiB: Number((rssKiB / 1024).toFixed(2)),
          command,
        })),
        network:
          network && "receivedBytes" in network
            ? {
                ...network,
                receivedBytesSinceLast: previous && "receivedBytes" in previous ? network.receivedBytes - previous.receivedBytes : null,
                sentBytesSinceLast: previous && "sentBytes" in previous ? network.sentBytes - previous.sentBytes : null,
              }
            : network,
      };
    }
    event("metrics", {
      platform: platform(),
      arch: arch(),
      services,
      gpu: await gpuUsage(),
    });
  } catch (error) {
    event("metrics_error", { message: error instanceof Error ? error.message : String(error) });
  }
}

async function captureProfile() {
  if (!profileEnabled || platform() !== "darwin") return;
  const server = children.get("api");
  if (!server?.pid) return;
  const processes = await processTree([server.pid]);
  const process = processes.find(({ command }) => command.endsWith("/disblock-server"));
  if (!process) return;
  const output = resolve(profileDir, `api-${Date.now()}.sample.txt`);
  const sample = spawn("sample", [String(process.pid), "5", "10", "-file", output], {
    cwd: root,
    stdio: "ignore",
  });
  sample.on("exit", () => event("profile_captured", { pid: process.pid, path: relative(root, output) }));
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  event("shutdown", {});
  for (const child of children.values()) {
    child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(exitCode), 1_000).unref();
}

process.on("SIGINT", () => shutdown());
process.on("SIGTERM", () => shutdown());

if (!noDocker) await command("docker", ["compose", "up", "-d", "postgres"]);
if (!noMigrate) await command("cargo", ["run", "-p", "disblock-server", "--", "migrate"]);

const apiPort = process.env.PORT ?? "8080";
const tunnelToken = process.env.CLOUDFLARE_TUNNEL_TOKEN?.trim();
const tunnelName = process.env.CLOUDFLARE_TUNNEL_NAME?.trim();
const interactionsOrigin = process.env.DEV_INTERACTIONS_URL?.trim().replace(/\/+$/, "");
const tunnelMode = noTunnel
  ? null
  : tunnelToken
    ? "cloudflared:token"
    : tunnelName
      ? `cloudflared:${tunnelName}`
      : null;

if (interactionsOrigin && !process.env.VITE_INTERACTIONS_ORIGIN) {
  process.env.VITE_INTERACTIONS_ORIGIN = interactionsOrigin;
}

event("ready", {
  web: "http://localhost:5173",
  api: `http://localhost:${apiPort}`,
  interactions: interactionsOrigin || null,
  tunnel: tunnelMode,
  hotReload: { web: "Vite HMR", api: "cargo-watch" },
  debug: { rustBacktrace: process.env.RUST_BACKTRACE, rustLog: process.env.RUST_LOG },
  report: profileEnabled ? relative(root, reportPath) : null,
});

start("api", "cargo", [
  "watch",
  "--watch",
  "crates/server",
  "--watch",
  "crates/program",
  "--watch",
  "Cargo.toml",
  "--watch",
  "Cargo.lock",
  "--delay",
  "0.5",
  ...(verbose ? ["--why"] : []),
  "--exec",
  "run -p disblock-server",
]);
start("web", "pnpm", ["--dir", "web", "dev"]);
if (!noTunnel) {
  if (tunnelToken) {
    start("tunnel", "cloudflared", ["tunnel", "run"], { TUNNEL_TOKEN: tunnelToken });
  } else if (tunnelName) {
    start("tunnel", "cloudflared", ["tunnel", "run", "--url", `http://localhost:${apiPort}`, tunnelName]);
  }
}

await metrics();
setInterval(() => void metrics(), reportIntervalMs).unref();
setInterval(() => void captureProfile(), profileIntervalMs).unref();
if (profileEnabled) setTimeout(() => void captureProfile(), 15_000).unref();
