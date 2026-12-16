#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { REPO_ROOT, loadAdminEnv, normalizeTarget } from "./lib/adminEnv.mjs";

const args = process.argv.slice(2);
if (args.length === 0 || args[0] === "-h" || args[0] === "--help") {
  console.log(`Usage: node scripts/admin-token.mjs <local|staging|production> <add|list|revoke|delete> [options]

Examples:
  pnpm admin-token local add --discord-id 123456789012345678 --label local
  pnpm admin-token staging add --discord-id 123456789012345678 --label laptop
  pnpm admin-token staging list
  pnpm admin-token staging revoke <TOKEN_UUID>
  pnpm admin-token production delete --discord-id 123456789012345678

Reads ADMIN_TOKEN_DATABASE_URL_<ENV> (or ADMIN_TOKEN_DATABASE_URL) from admin/.env.local or .env.`);
  process.exit(0);
}

let target;
try {
  target = normalizeTarget(args[0]);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(2);
}

const subArgs = args.slice(1);
if (subArgs.length === 0) {
  console.error("Missing admin-token subcommand (add, list, revoke, delete).");
  process.exit(2);
}

const env = await loadAdminEnv();
const dbVar = `ADMIN_TOKEN_DATABASE_URL_${target.toUpperCase()}`;
const dbUrl = (env[dbVar] || (target === "local" ? env.ADMIN_TOKEN_DATABASE_URL || env.DATABASE_URL : "")).trim();
if (!dbUrl) {
  console.error(
    `Missing ${dbVar} in admin/.env.local (or .env).\n` +
      `Configure the restricted \`disblock_token_admin\` Postgres connection string for ${target}.`,
  );
  process.exit(1);
}

const result = spawnSync(
  "cargo",
  ["run", "-q", "-p", "disblock-server", "--", "admin-token", ...subArgs],
  {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      ADMIN_TOKEN_DATABASE_URL: dbUrl,
      // Check queries against .sqlx, so building the CLI never needs the local database.
      SQLX_OFFLINE: "true",
    },
    stdio: "inherit",
  },
);
process.exit(result.status ?? 1);
