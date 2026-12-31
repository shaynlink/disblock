#!/usr/bin/env node
import { execFileSync } from "node:child_process";

export const REQUIRED_GITHUB_VARIABLES = [
  "FLY_APP",
  "HEALTH_URL",
  "CLOUDFLARE_ACCOUNT_ID",
  "SITE_URL",
  "LEGAL_PUBLISHER",
  "LEGAL_FORM",
  "LEGAL_ADDRESS",
  "LEGAL_REGISTRATION",
  "LEGAL_VAT",
  "LEGAL_PUBLICATION_DIRECTOR",
  "R2_ENDPOINT",
];

export const REQUIRED_GITHUB_SECRETS = [
  "FLY_API_TOKEN",
  "CLOUDFLARE_API_TOKEN",
  // Uploads the source maps: without them, Sentry only shows minified code.
  "SENTRY_AUTH_TOKEN",
];

export const REQUIRED_FLY_SECRETS = [
  "DATABASE_URL",
  "MIGRATION_DATABASE_URL",
  "PUBLIC_URL",
  "DISCORD_CLIENT_ID",
  "DISCORD_CLIENT_SECRET",
  "ENCRYPTION_KEY",
  "ORIGIN_SECRET",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_NANO_MONTH",
  "STRIPE_PRICE_NANO_YEAR",
  "STRIPE_PRICE_STARTER_MONTH",
  "STRIPE_PRICE_STARTER_YEAR",
  "STRIPE_PRICE_PRO_MONTH",
  "STRIPE_PRICE_PRO_YEAR",
  "STRIPE_PRICE_ULTRA_MONTH",
  "STRIPE_PRICE_ULTRA_YEAR",
  "STRIPE_PRICE_MAX_MONTH",
  "STRIPE_PRICE_MAX_YEAR",
  "STRIPE_PRICE_CREDITS_5",
  "STRIPE_PRICE_CREDITS_10",
  "STRIPE_PRICE_CREDITS_20",
  "R2_ENDPOINT",
  "R2_BUCKET",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "SENTRY_DSN",
];

const OPTIONAL_GITHUB_VARIABLES = ["SUPPORT_DISCORD_URL", "STATUS_PAGE_URL"];

/** Return the missing names without reading or printing a secret value. */
function missing(required, available) {
  const names = new Set(available.map((item) => item.name));
  return required.filter((name) => !names.has(name));
}

/**
 * Check the state that the production deploy workflow depends on. It deliberately
 * accepts only resource metadata, so callers can safely log the report.
 */
export function assessProductionReadiness({
  githubVariables,
  githubSecrets,
  flySecrets,
  machines,
  requireMachine = true,
}) {
  const missingGithubVariables = missing(REQUIRED_GITHUB_VARIABLES, githubVariables);
  const missingGithubSecrets = missing(REQUIRED_GITHUB_SECRETS, githubSecrets);
  const missingFlySecrets = missing(REQUIRED_FLY_SECRETS, flySecrets);
  const missingSupportVariables = missing(OPTIONAL_GITHUB_VARIABLES, githubVariables);
  const startedMachines = machines.filter((machine) => machine.state === "started");
  const healthyMachines = startedMachines.filter(
    (machine) => machine.host_status === "ok" && machine.checks?.every((check) => check.status === "passing"),
  );
  let machineIssue = null;
  if (requireMachine) {
    if (machines.length !== 1) {
      machineIssue = `expected exactly one Fly machine, found ${machines.length}`;
    } else if (healthyMachines.length !== 1) {
      machineIssue = "the sole Fly machine is not started and healthy";
    }
  }

  return {
    ready:
      missingGithubVariables.length === 0 &&
      missingGithubSecrets.length === 0 &&
      missingFlySecrets.length === 0 &&
      machineIssue === null,
    missingGithubVariables,
    missingGithubSecrets,
    missingFlySecrets,
    missingSupportVariables,
    machineIssue,
    machineCount: machines.length,
    phase: requireMachine ? "live" : "preflight",
  };
}

function run(command, args) {
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const detail = error instanceof Error && "stderr" in error ? String(error.stderr).trim() : "";
    throw new Error(`${command} ${args.slice(0, 2).join(" ")} failed${detail ? `: ${detail}` : ""}`);
  }
}

function json(command, args) {
  return JSON.parse(run(command, args));
}

function render(report) {
  const lines = [
    `Production ${report.phase === "preflight" ? "preflight" : "readiness"}: ${report.ready ? "READY" : "BLOCKED"}`,
  ];
  for (const [label, names] of [
    ["Missing GitHub variables", report.missingGithubVariables],
    ["Missing GitHub secrets", report.missingGithubSecrets],
    ["Missing Fly secrets", report.missingFlySecrets],
  ]) {
    if (names.length > 0) {
      lines.push(`${label}: ${names.join(", ")}`);
    }
  }
  if (report.machineIssue) {
    lines.push(`Fly machine: ${report.machineIssue}`);
  }
  if (report.missingSupportVariables.length > 0) {
    lines.push(`Optional public support variables missing: ${report.missingSupportVariables.join(", ")}`);
  }
  if (!report.ready) {
    lines.push("Next step: configure production with scripts/configure-secrets.sh production, then deploy once.");
  }
  return lines.join("\n");
}

if (import.meta.main) {
  const asJson = process.argv.includes("--json");
  const preflight = process.argv.includes("--preflight");
  const report = assessProductionReadiness({
    githubVariables: json("gh", ["variable", "list", "--env", "production", "--json", "name"]),
    githubSecrets: json("gh", ["secret", "list", "--env", "production", "--json", "name"]),
    flySecrets: json("fly", ["secrets", "list", "--app", "disblock-api", "--json"]),
    machines: json("fly", ["machines", "list", "--app", "disblock-api", "--json"]),
    requireMachine: !preflight,
  });
  console.log(asJson ? JSON.stringify(report) : render(report));
  process.exitCode = report.ready ? 0 : 1;
}
