import assert from "node:assert/strict";
import test from "node:test";
import {
  REQUIRED_FLY_SECRETS,
  REQUIRED_GITHUB_SECRETS,
  REQUIRED_GITHUB_VARIABLES,
  assessProductionReadiness,
} from "./production-readiness.mjs";

const named = (names) => names.map((name) => ({ name }));
const healthyMachine = {
  state: "started",
  host_status: "ok",
  checks: [{ status: "passing" }],
};

test("does not require optional legal contact details", () => {
  assert.deepEqual(
    REQUIRED_GITHUB_VARIABLES.filter((name) =>
      ["LEGAL_EMAIL", "LEGAL_PHONE", "LEGAL_CONSUMER_MEDIATOR"].includes(name),
    ),
    [],
  );
});

test("accepts a fully configured, single-machine production deployment", () => {
  assert.deepEqual(
    assessProductionReadiness({
      githubVariables: named([...REQUIRED_GITHUB_VARIABLES, "SUPPORT_DISCORD_URL", "STATUS_PAGE_URL"]),
      githubSecrets: named(REQUIRED_GITHUB_SECRETS),
      flySecrets: named(REQUIRED_FLY_SECRETS),
      machines: [healthyMachine],
    }),
    {
      ready: true,
      missingGithubVariables: [],
      missingGithubSecrets: [],
      missingFlySecrets: [],
      missingSupportVariables: [],
      machineIssue: null,
      machineCount: 1,
      phase: "live",
    },
  );
});

test("reports metadata gaps and refuses a missing or unhealthy machine", () => {
  const report = assessProductionReadiness({
    githubVariables: named(["FLY_APP"]),
    githubSecrets: [],
    flySecrets: [],
    machines: [],
  });

  assert.equal(report.ready, false);
  assert.deepEqual(report.missingGithubSecrets, REQUIRED_GITHUB_SECRETS);
  assert.deepEqual(report.missingFlySecrets, REQUIRED_FLY_SECRETS);
  assert.equal(report.machineIssue, "expected exactly one Fly machine, found 0");
  assert.deepEqual(report.missingSupportVariables, ["SUPPORT_DISCORD_URL", "STATUS_PAGE_URL"]);
});

test("preflight accepts configured production before its first machine exists", () => {
  const report = assessProductionReadiness({
    githubVariables: named(REQUIRED_GITHUB_VARIABLES),
    githubSecrets: named(REQUIRED_GITHUB_SECRETS),
    flySecrets: named(REQUIRED_FLY_SECRETS),
    machines: [],
    requireMachine: false,
  });

  assert.equal(report.ready, true);
  assert.equal(report.machineIssue, null);
  assert.equal(report.phase, "preflight");
});
