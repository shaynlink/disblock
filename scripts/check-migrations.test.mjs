import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("check-migrations.sh", import.meta.url));

/** A repository whose `main` got one commit per migration, in order, checked out on a branch. */
async function repository(t, merged) {
  const directory = await mkdtemp(join(tmpdir(), "check-migrations-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const git = (...args) => {
    const identity = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"];
    const { status, stderr } = spawnSync("git", [...identity, ...args], { cwd: directory, encoding: "utf8" });
    assert.equal(status, 0, stderr);
  };
  const path = (name) => join(directory, "migrations", `${name}.sql`);
  const add = (name, sql = `-- ${name}\n`) => writeFile(path(name), sql);
  git("init", "-q", "-b", "main");
  await mkdir(join(directory, "migrations"));
  for (const name of merged) {
    await add(name);
    git("add", ".");
    git("commit", "-q", "-m", name);
  }
  git("switch", "-q", "-c", "branch");
  return {
    add,
    move: (from, to) => rename(path(from), path(to)),
    remove: (name) => rm(path(name)),
    check: () => {
      const { status, stderr } = spawnSync(script, ["main"], { cwd: directory, encoding: "utf8" });
      return { status, stderr };
    },
  };
}

function refused({ status, stderr }, reason) {
  assert.equal(status, 1);
  assert.match(stderr, reason);
}

test("a later migration is accepted", async (t) => {
  const { add, check } = await repository(t, ["1_users"]);
  await add("2_bots");
  assert.deepEqual(check(), { status: 0, stderr: "" });
});

test("two new migrations cannot share a version", async (t) => {
  const { add, check } = await repository(t, ["1_users"]);
  await add("2_bots");
  await add("2_media");
  refused(check(), /several migrations share a version: 2/);
});

test("two merged migrations cannot share a version", async (t) => {
  const { check } = await repository(t, ["1_users", "2_media", "2_bots"]);
  refused(check(), /several migrations share a version: 2/);
});

test("a merged migration cannot be renumbered, edited or deleted", async (t) => {
  const { add, move, remove, check } = await repository(t, ["1_users", "2_bots"]);
  await move("2_bots", "3_bots");
  refused(check(), /2_bots\.sql is on main but not here/);
  await remove("3_bots");
  refused(check(), /2_bots\.sql is on main but not here/);
  await add("2_bots", "-- edited\n");
  refused(check(), /2_bots\.sql differs from main/);
});

// `2_media` is merged first and sorts last: the order of the merges decides, not the names.
test("the second migration merged with a version moves to a later one", async (t) => {
  const { move, check } = await repository(t, ["1_users", "2_media", "2_bots"]);
  await move("2_bots", "3_bots");
  assert.deepEqual(check(), { status: 0, stderr: "" });
});

test("the first migration merged with a version stays", async (t) => {
  const { move, check } = await repository(t, ["1_users", "2_media", "2_bots"]);
  await move("2_media", "3_media");
  refused(check(), /2_media\.sql is on main but not here/);
});

test("a migration that moves keeps its contents", async (t) => {
  const { add, remove, check } = await repository(t, ["1_users", "2_media", "2_bots"]);
  await remove("2_bots");
  await add("3_bots", "-- edited\n");
  refused(check(), /2_bots\.sql is on main but not here/);
});

test("a migration that moves goes after the latest one", async (t) => {
  const { move, check } = await repository(t, ["1_users", "3_media", "3_bots"]);
  await move("3_bots", "2_bots");
  refused(check(), /2_bots\.sql must sort after main's latest migration \(3\)/);
});
