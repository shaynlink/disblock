import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export const TARGET_APPS = {
  local: null,
  staging: "disblock-api-staging",
  production: "disblock-api",
};

/** Parse a dotenv file without overriding already-set variables in `env`. */
export async function mergeEnvFile(filePath, env) {
  if (!existsSync(filePath)) {
    return;
  }
  const contents = await readFile(filePath, "utf8");
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!match || env[match[1]] !== undefined) {
      continue;
    }
    env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2").trim();
  }
}

/** Load process env layered with `admin/.env.local`, `admin/.env`, and root `.env`. */
export async function loadAdminEnv() {
  const env = { ...process.env };
  await mergeEnvFile(resolve(REPO_ROOT, "admin/.env.local"), env);
  await mergeEnvFile(resolve(REPO_ROOT, "admin/.env"), env);
  await mergeEnvFile(resolve(REPO_ROOT, ".env"), env);
  return env;
}

export function normalizeTarget(raw) {
  const target = (raw ?? "local").trim().toLowerCase();
  if (!(target in TARGET_APPS)) {
    throw new Error(`Unknown target "${raw}". Expected local, staging, or production.`);
  }
  return target;
}
