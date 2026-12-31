import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("choose-runner.sh", import.meta.url));

/** Runs the script with a `gh` that answers `dispatch` and `status`, and records its calls. */
async function choose(t, { dispatch, status = "exit 1", interrupt = false }) {
  const directory = await mkdtemp(join(tmpdir(), "choose-runner-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const calls = join(directory, "calls");
  const gh = join(directory, "gh");
  await writeFile(
    gh,
    `#!/usr/bin/env bash
echo "$*" >> "${calls}"
case "$*" in
  */dispatches*) ${dispatch} ;;
  */cancel*) ;;
  *) ${status} ;;
esac
`,
  );
  await chmod(gh, 0o755);
  const child = spawn(script, ["main"], {
    env: {
      ...process.env,
      PATH: `${directory}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "acme/app",
      PROBE_TIMEOUT_SECONDS: "1",
      PROBE_INTERVAL_SECONDS: "0.1",
    },
  });
  let stdout = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.resume();
  if (interrupt) setTimeout(() => child.kill("SIGINT"), 500);
  const code = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(code, interrupt ? 130 : 0);
  return { label: stdout, cancelled: (await readFile(calls, "utf8")).includes("runs/42/cancel") };
}

const cases = [
  ["Oasys takes the probe", { dispatch: "echo 42", status: "echo completed success" }, "oasys-ci", false],
  ["nobody takes the probe", { dispatch: "echo 42", status: "echo queued null" }, "ubuntu-24.04", true],
  ["the probe fails", { dispatch: "echo 42", status: "echo completed failure" }, "ubuntu-24.04", false],
  ["GitHub refuses the probe", { dispatch: "exit 1" }, "ubuntu-24.04", false],
  ["GitHub does not name the run", { dispatch: "echo" }, "ubuntu-24.04", false],
  ["the state of the probe stays unknown", { dispatch: "echo 42", status: "exit 1" }, "ubuntu-24.04", true],
];

for (const [name, answers, label, cancelled] of cases) {
  test(`${name}: ${label}`, { concurrency: true }, async (t) => {
    assert.deepEqual(await choose(t, answers), { label: `${label}\n`, cancelled });
  });
}

test("a cancelled run withdraws its probe", { concurrency: true }, async (t) => {
  const answers = { dispatch: "echo 42", status: "echo queued null", interrupt: true };
  assert.deepEqual(await choose(t, answers), { label: "", cancelled: true });
});
