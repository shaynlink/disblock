#!/usr/bin/env node
// Development environment on Oasys (namespace `disblock-dev`): applies it, then keeps the
// pods' copy of the sources in step with this checkout until Ctrl+C.

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, watch } from "node:fs";
import { mkdir, readFile, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { REPO_ROOT, loadAdminEnv, mergeEnvFile } from "./lib/adminEnv.mjs";

const NAMESPACE = "disblock-dev";
const PLATFORM = "oasys-platform";
const MANIFEST = "oasys.yaml";
const HOSTS = ["disblock.oasys", "hooks.disblock.oasys", "admin.disblock.oasys"];
const OVERLAY = "deploy/oasys/dev.yaml";
const oasysHome = process.env.OASYS_HOME ?? resolve(homedir(), ".oasys");
const kubeconfig = resolve(oasysHome, "cri/kubeconfig");
// The only host directory Oasys lets pods mount.
const workspace = resolve(oasysHome, "cri/hostpaths", NAMESPACE);
// Secrets and the Mac's own build outputs never reach the pods.
const EXCLUDED = [
  ".git",
  ".claude",
  ".dev",
  ".env",
  "*.local",
  ".DS_Store",
  ".playwright-mcp",
  ".trunk",
  ".wrangler",
  "node_modules",
  "dist",
  "/target",
];
const IGNORED_EVENT =
  /(^|\/)(\.git|\.claude|\.dev|\.playwright-mcp|\.trunk|\.wrangler|node_modules|dist)(\/|$)|^target(\/|$)/;

/** Keep the certificate/DNS route Oasys renders, but never apply its public admin rule. */
function stripPublicAdminIngress(document) {
  if (!/^kind: Ingress$/m.test(document) || !/^  name: oasys-ingress$/m.test(document)) {
    return document;
  }
  return document
    .replace(/^        - admin\.disblock\.oasys\n/m, "")
    .replace(
      /\n    - host: admin\.disblock\.oasys\n      http:\n        paths:\n          - path: \/\n            pathType: Prefix\n            backend:\n              service:\n                name: admin\n                port:\n                  number: 5174(?=\n|$)/,
      "",
    );
}

const args = new Set(process.argv.slice(2).filter((arg) => arg !== "--"));
if (args.has("--help") || args.has("-h")) {
  console.log(`Usage: pnpm dev:oasys [options]

Applies oasys.yaml and deploy/oasys/dev.yaml, then copies every source change to the pods.

Options:
  --sync-only  Only copy the sources: the environment is already applied.
  --once       Do not watch the sources: exit once everything is applied.
  -h, --help   Show this help.`);
  process.exit(0);
}
for (const arg of args) {
  if (arg !== "--sync-only" && arg !== "--once") {
    console.error(`Unknown option: ${arg}`);
    process.exit(2);
  }
}

/** Run a command; `input` goes to its stdin, so secrets stay out of the process list. */
function run(command, commandArgs, { input, capture = false, allowFailure = false } = {}) {
  return new Promise((done, fail) => {
    const child = spawn(command, commandArgs, {
      cwd: REPO_ROOT,
      env: { ...process.env, KUBECONFIG: kubeconfig },
      stdio: [input === undefined ? "ignore" : "pipe", capture ? "pipe" : "inherit", "inherit"],
    });
    let output = "";
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.once("error", fail);
    child.once("close", (code) =>
      code === 0 || allowFailure
        ? done({ code, output: output.trim() })
        : fail(new Error(`${command} ${commandArgs[0]} exited with status ${code}`)),
    );
    if (input !== undefined) child.stdin.end(input);
  });
}

async function sync() {
  // Mount point of the pod's own packages, inside a share it cannot write to.
  await mkdir(resolve(workspace, "web/node_modules"), { recursive: true });
  await mkdir(resolve(workspace, "admin/node_modules"), { recursive: true });
  await run("rsync", [
    "-a",
    "--delete",
    ...EXCLUDED.map((pattern) => `--exclude=${pattern}`),
    `${REPO_ROOT}/`,
    `${workspace}/`,
  ]);
}

/**
 * What `oasys env apply` does, minus the Cilium policy: on a cluster without Cilium it
 * stops there, before the Secret and the workloads. The standard NetworkPolicy remains.
 */
async function applyEnvironment() {
  await run("oasys", ["env", "render", "--file", MANIFEST], { capture: true });
  for (const host of HOSTS) await run("oasys", ["dns", "add", host]);
  const rendered = resolve(oasysHome, "manifests", NAMESPACE);
  const files = (await readdir(rendered)).filter((name) => /^\d\d-.*\.yaml$/.test(name)).sort();
  for (const name of files) {
    const documents = (await readFile(resolve(rendered, name), "utf8"))
      .split(/^---$/m)
      .filter((document) => !/^kind: CiliumNetworkPolicy$/m.test(document));
    await run(
      "kubectl",
      ["apply", "--server-side", "--force-conflicts", "--field-manager=oasys", "-f", "-"],
      { input: documents.map(stripPublicAdminIngress).join("---") },
    );
  }
}

async function applyAppSecret() {
  const env = {};
  await mergeEnvFile(resolve(REPO_ROOT, ".env"), env);
  const discordNames = ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET"];
  const missingDiscord = discordNames.filter((name) => !env[name]);
  if (missingDiscord.length > 0) {
    const { output: existingDiscordValues } = await run(
      "kubectl",
      [
        "get",
        "secret",
        "disblock-app",
        "-n",
        NAMESPACE,
        "--ignore-not-found",
        "-o",
        "jsonpath={.data.DISCORD_CLIENT_ID}{\"/\"}{.data.DISCORD_CLIENT_SECRET}",
      ],
      { capture: true },
    );
    if (existingDiscordValues.split("/").every(Boolean)) {
      console.log("[oasys] Reusing the existing disblock-app Discord credentials.");
      return;
    }
    throw new Error(`${missingDiscord.join(" and ")} is missing from .env`);
  }
  // Bot tokens in this database are encrypted with this key: keep the first one.
  const { output } = await run(
    "kubectl",
    [
      "get",
      "secret",
      "disblock-app",
      "-n",
      NAMESPACE,
      "--ignore-not-found",
      "-o",
      "jsonpath={.data.ENCRYPTION_KEY}",
    ],
    { capture: true },
  );
  const secret = {
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name: "disblock-app", namespace: NAMESPACE },
    stringData: {
      DISCORD_CLIENT_ID: env.DISCORD_CLIENT_ID,
      DISCORD_CLIENT_SECRET: env.DISCORD_CLIENT_SECRET,
      ENCRYPTION_KEY: output
        ? Buffer.from(output, "base64").toString("utf8")
        : randomBytes(32).toString("base64"),
    },
  };
  await run("kubectl", ["apply", "--server-side", "--field-manager=disblock-dev", "-f", "-"], {
    input: JSON.stringify(secret),
  });
}

/** Environment variables from a Secret are read only when the API pod starts. */
async function refreshAppSecret() {
  await applyAppSecret();
  console.log("[sync] .env changed: restarting API to load updated app secrets");
  await run("kubectl", ["rollout", "restart", "deployment/api", "-n", NAMESPACE]);
  await run("kubectl", ["rollout", "status", "deployment/api", "-n", NAMESPACE, "--timeout=300s"]);
}

/**
 * The browser never sees either value: Vite uses ADMIN_TOKEN only when proxying
 * `/admin` to the production API, while the Fly sidecar consumes an
 * app-scoped Fly deploy token. It can establish the tunnel but cannot manage
 * other Fly applications.
 */
async function applyAdminSecret() {
  const appEnv = { ...process.env };
  await mergeEnvFile(resolve(REPO_ROOT, ".env"), appEnv);
  const adminEnv = await loadAdminEnv();
  let adminToken = (adminEnv.ADMIN_TOKEN_PRODUCTION || "").trim();
  const flyAccessToken = (appEnv.OASYS_FLY_DEPLOY_TOKEN || "").trim();
  if (!adminToken) {
    const { output: existingAdminToken } = await run(
      "kubectl",
      [
        "get",
        "secret",
        "disblock-admin",
        "-n",
        NAMESPACE,
        "--ignore-not-found",
        "-o",
        "jsonpath={.data.ADMIN_TOKEN}",
      ],
      { capture: true },
    );
    adminToken = existingAdminToken
      ? Buffer.from(existingAdminToken, "base64").toString("utf8")
      : "";
    if (!adminToken) {
      throw new Error(
        "ADMIN_TOKEN_PRODUCTION is missing from admin/.env.local or admin/.env, and no existing Oasys admin token can be reused",
      );
    }
  }
  if (!flyAccessToken) {
    const { output: existingTunnelToken } = await run(
      "kubectl",
      [
        "get",
        "secret",
        "disblock-admin",
        "-n",
        NAMESPACE,
        "--ignore-not-found",
        "-o",
        "jsonpath={.data.FLY_ACCESS_TOKEN}",
      ],
      { capture: true },
    );
    if (!existingTunnelToken) {
      throw new Error(
        "OASYS_FLY_DEPLOY_TOKEN is missing from .env (create it with `fly tokens create deploy -a disblock-api`)",
      );
    }
  }
  const stringData = { ADMIN_TOKEN: adminToken };
  if (flyAccessToken) stringData.FLY_ACCESS_TOKEN = flyAccessToken;
  await run(
    "kubectl",
    ["apply", "--server-side", "--force-conflicts", "--field-manager=disblock-admin", "-f", "-"],
    {
      input: JSON.stringify({
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: "disblock-admin", namespace: NAMESPACE },
        stringData,
      }),
    },
  );
}

/** Register this protected project route with Dex without reading or logging its client secret. */
async function applyAdminSsoRedirect() {
  const redirectUri = "https://admin.disblock.oasys/oauth2/callback";
  const { output: rawSecret } = await run(
    "kubectl",
    ["get", "secret", "dex", "-n", "oasys-auth", "-o", "json"],
    { capture: true },
  );
  const secret = JSON.parse(rawSecret);
  const encodedConfig = secret.data?.["config.yaml"];
  if (!encodedConfig) throw new Error("Oasys Dex config secret has no config.yaml");
  const config = Buffer.from(encodedConfig, "base64").toString("utf8");
  if (config.includes(redirectUri)) return;

  const proxyIndex = config.indexOf("- id: oauth2-proxy");
  const redirectsIndex = config.indexOf("  redirectURIs:\n", proxyIndex);
  if (proxyIndex < 0 || redirectsIndex < 0) {
    throw new Error("Could not find OAuth2 Proxy redirects in the Oasys Dex config");
  }
  const insertAt = redirectsIndex + "  redirectURIs:\n".length;
  const updatedConfig = `${config.slice(0, insertAt)}  - ${redirectUri}\n${config.slice(insertAt)}`;
  await run(
    "kubectl",
    ["apply", "--server-side", "--force-conflicts", "--field-manager=disblock-admin", "-f", "-"],
    {
      input: JSON.stringify({
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: "dex", namespace: "oasys-auth" },
        type: "Opaque",
        data: { "config.yaml": Buffer.from(updatedConfig).toString("base64") },
      }),
    },
  );
  await run("kubectl", ["rollout", "restart", "deployment/dex", "-n", "oasys-auth"]);
  await run("kubectl", ["rollout", "status", "deployment/dex", "-n", "oasys-auth", "--timeout=120s"]);
  console.log(`[oasys] Registered ${redirectUri} with Dex.`);
}

/** Create the project's role and database from the script Oasys renders. */
async function provisionDatabase() {
  const primary = "cnpg.io/cluster=oasys-postgres,cnpg.io/instanceRole=primary";
  await run("kubectl", [
    "wait",
    "pod",
    "-n",
    PLATFORM,
    "-l",
    primary,
    "--for=condition=Ready",
    "--timeout=300s",
  ]);
  const sql = await readFile(
    resolve(oasysHome, "manifests", NAMESPACE, "provision-postgres.sql"),
    "utf8",
  );
  const { output: pod } = await run(
    "kubectl",
    ["get", "pods", "-n", PLATFORM, "-l", primary, "-o", "jsonpath={.items[0].metadata.name}"],
    { capture: true },
  );
  await run(
    "kubectl",
    [
      "exec",
      "-i",
      "-n",
      PLATFORM,
      pod,
      "-c",
      "postgres",
      "--",
      "psql",
      "-q",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
    ],
    { input: sql },
  );
}

if (!existsSync(kubeconfig)) {
  console.error(`No Oasys cluster found (${kubeconfig}): run \`oasys cri up\` first.`);
  process.exit(1);
}

await sync();
if (!args.has("--sync-only")) {
  await applyEnvironment();
  await applyAppSecret();
  await applyAdminSecret();
  await applyAdminSsoRedirect();
  await provisionDatabase();
  await run("kubectl", [
    "apply",
    "--server-side",
    "--force-conflicts",
    "--field-manager=disblock-dev",
    "-f",
    OVERLAY,
  ]);
  console.log(`
App       https://disblock.oasys
Webhooks  https://hooks.disblock.oasys
Admin     https://admin.disblock.oasys (Oasys SSO required; production data)
Logs      KUBECONFIG=${kubeconfig} kubectl -n ${NAMESPACE} logs -f deploy/api
`);
}

if (!args.has("--once")) {
  let timer;
  let running = Promise.resolve();
  let sourcesDirty = false;
  let secretsDirty = false;
  const watcher = watch(REPO_ROOT, { recursive: true }, (_event, file) => {
    const changed = file?.replaceAll("\\", "/");
    if (changed === ".env") {
      secretsDirty = true;
    } else if (changed && IGNORED_EVENT.test(changed)) {
      return;
    } else {
      sourcesDirty = true;
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      const syncSources = sourcesDirty;
      const syncSecrets = secretsDirty;
      sourcesDirty = false;
      secretsDirty = false;
      running = running
        .then(async () => {
          if (syncSources) await sync();
          if (syncSecrets) await refreshAppSecret();
        })
        .catch((error) => console.error(`[sync] ${error.message}`));
    }, 200);
  });
  process.on("SIGINT", () => {
    watcher.close();
    process.exit(0);
  });
  console.log("[sync] copying source changes to the pods; Ctrl+C stops the copy, not the pods");
}
