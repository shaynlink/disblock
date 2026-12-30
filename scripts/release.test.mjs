import assert from "node:assert/strict";
import { test } from "node:test";
import { bump, changelog, plan, validate } from "./release.mjs";
import { verify } from "./verify-deploy.mjs";

const notes = {
  title: "Changes",
  summary: "The latest changes to the bot editor.",
  changes: ["Added a block."],
};
const entry = (version) => ({ version, en: notes, fr: notes });
const first = entry("0.9.0");
const second = entry("0.10.0");
const sha = "a".repeat(40);
const published = { tag_name: "v0.9.0", published_at: "2026-12-29T04:50:00Z" };

test("bump the selected component and reset lower components", () => {
  assert.equal(bump("0.9.9", "major"), "1.0.0");
  assert.equal(bump("0.9.9", "minor"), "0.10.0");
  assert.equal(bump("0.9.9", "patch"), "0.9.10");
  assert.throws(() => bump("0.9.9", "beta"));
});

test("only complete, translated stable versions in descending order", () => {
  validate([second, first]);
  for (const entries of [
    [first, second],
    [second, second],
    [entry("0.01.2")],
    [entry("0.9.1-beta")],
    [{ ...first, fr: null }],
    [{ ...first, fr: { ...notes, changes: ["a", "b"] } }],
  ]) {
    assert.throws(() => validate(entries));
  }
});

test("sync preserves pending and historical notes and is idempotent", () => {
  const template = "Pending\n<!-- releases:start -->\n<!-- releases:end -->\nHistory";
  const updated = changelog(template, [second, first]);
  assert.match(updated, /^Pending\n.*\n\n## \[0.10.0\]/);
  assert(updated.endsWith("\nHistory"));
  assert.equal(changelog(updated, [second, first]), updated);
});

test("the first deploy excludes pending notes until verified", () => {
  const result = plan(
    [second, first],
    [published, { tag_name: "v0.11.0", draft: true }],
    sha,
    () => null,
    () => [first],
  );
  assert.equal(result.pending, true);
  assert.deepEqual(result.dates, { "0.9.0": "2026-12-29" });
});

test("reject a tag collision, an unpublished gap and a rewrite of history", () => {
  assert.throws(() => plan([first], [], sha, () => sha), /Tag already/);
  assert.throws(() => plan([second, first], [], sha, () => null), /unpublished/);
  assert.throws(() => plan([second], [published], sha, () => null), /Missing/);
  assert.throws(
    () =>
      plan(
        [second, first],
        [published],
        sha,
        () => null,
        () => [],
      ),
    /immutable/,
  );
  assert.throws(() => plan([entry("0.8.0")], [published], sha, () => null), /older/);
});

test("rollback is repeatable only for the exact published SHA", () => {
  const versions = [published, { ...published, tag_name: "v0.10.0" }];
  assert.throws(() => plan([first], versions, sha, () => "different"), /another SHA/);
  assert.equal(
    plan(
      [first],
      versions,
      sha,
      () => sha,
      () => [first],
    ).pending,
    false,
  );
});

const site = "https://disblock.example";
function mockSite(broken = "") {
  return (url) => {
    const path = new URL(url).pathname;
    const prefix = path.startsWith("/fr/") ? "/fr" : "";
    const article = `${prefix}/blog/release-0-9-0/`;
    if (path === "/api/health") {
      return new Response("ok", {
        headers: { "x-disblock-revision": broken === "api" ? "old" : sha },
      });
    }
    if (path === broken) return new Response("fallback");
    if (path.endsWith("rss.xml")) return new Response(`<link>${site}${article}</link>`);
    return new Response(`<link rel="canonical" href="${site}${path}">
      <meta name="disblock-revision" content="${broken === "web" ? "old" : sha}">
      <meta name="disblock-version" content="0.9.0"><a href="${article}">Notes</a>`);
  };
}

test("both production checks pass on the expected revision", async () => {
  await verify(site, sha, undefined, mockSite());
  await verify(site, sha, "0.9.0", mockSite());
});

test("a stale service, a fallback page or a missing translated feed blocks publication", async () => {
  for (const broken of ["api", "web", "/fr/blog/", "/blog/release-0-9-0/", "/fr/blog/rss.xml"]) {
    await assert.rejects(verify(site, sha, "0.9.0", mockSite(broken)));
  }
});
