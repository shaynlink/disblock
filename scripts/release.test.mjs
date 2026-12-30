import { LOCALE_META, SUPPORTED_LOCALES, localeOfSegment } from "../web/src/i18n/locales.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { bump, changelog, checkAnnouncement, discordLinks, plan, validate } from "./release.mjs";
import { notifyChangelog } from "./notify-changelog.mjs";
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

test("Discord links display each locale’s flag or a globe for Latin America", () => {
  const links = discordLinks("release-0-3-1");
  const flags = [...links.matchAll(/\[(\p{Regional_Indicator}{2}|🌎) [^\]]+\]\(/gu)];
  assert.equal(flags.length, SUPPORTED_LOCALES.length);
  assert(links.includes("[🇬🇧 English](https://disblock.org/blog/release-0-3-1/)"));
  assert(links.includes("[🇫🇷 Français](https://disblock.org/fr/blog/release-0-3-1/)"));
  assert(links.includes("[🇪🇸 Español](https://disblock.org/es/blog/release-0-3-1/)"));
  assert(links.includes("[🌎 Español LATAM](https://disblock.org/es-419/blog/release-0-3-1/)"));
  assert(links.includes("[🇧🇷 Português BR](https://disblock.org/pt-br/blog/release-0-3-1/)"));
});

test("Discord embeds link to each language once and fit the message limits", () => {
  const urls = [...discordLinks().matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]);
  assert.deepEqual(urls, SUPPORTED_LOCALES.map((locale) =>
    `https://disblock.org${LOCALE_META[locale].routePrefix}/blog/{var:releaseslug}/`
  ));
  checkAnnouncement(first);
  const check = (en) => checkAnnouncement({ ...first, en: { ...notes, ...en } });
  assert.throws(() => check({ title: "x".repeat(256) }), /title/);
  assert.throws(() => check({ changes: ["x".repeat(4096)] }), /notes/);
  assert.throws(() => check({ title: "x".repeat(210), changes: ["x".repeat(4050)] }), /both embeds/);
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
  assert.deepEqual(result.dates, { "0.9.0": published.published_at });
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
    const prefix = path.split("/blog/")[0];
    const lang = localeOfSegment(prefix.slice(1)) ?? "en";
    const article = `${prefix}/blog/release-0-9-0/`;
    if (path === "/api/health") {
      return new Response("ok", {
        headers: { "x-disblock-revision": broken === "api" ? "old" : sha },
      });
    }
    if (path === broken) return new Response("fallback");
    if (path.endsWith("/changelog/rss.xml")) {
      return new Response(
        `<rss><channel>
        <atom:link href="${site}${path}" rel="self"/>
        <atom:link href="https://pubsubhubbub.appspot.com/" rel="hub"/>
        ${broken === "stale" ? "<item><link>old</link></item>" : ""}
        <item><link>${site}${article}</link></item>
      </channel></rss>`,
        {
          headers: {
            "content-type": "application/rss+xml; charset=utf-8",
            "x-disblock-version": broken === "bell" ? "none" : "0.9.0",
          },
        },
      );
    }
    if (path.endsWith("rss.xml")) return new Response(`<link>${site}${article}</link>`);
    return new Response(`<html lang="${broken === "wrong-lang" && lang === "ja" ? "en" : lang}"><link rel="canonical" href="${site}${path}">
      <meta name="disblock-revision" content="${broken === "web" ? "old" : sha}">
      <meta name="disblock-version" content="0.9.0"><a href="${article}">Notes</a>`);
  };
}

test("both production checks pass on the expected revision", async () => {
  await verify(site, sha, undefined, mockSite());
  await verify(site, sha, "0.9.0", mockSite());
});

test("a stale service, a fallback page or a missing translated feed blocks publication", async () => {
  for (const broken of [
    "api",
    "web",
    "/fr/blog/",
    "/blog/release-0-9-0/",
    "/es-419/blog/release-0-9-0/",
    "/zh-tw/blog/release-0-9-0/",
    "wrong-lang",
    "/fr/blog/rss.xml",
    "/fr/blog/changelog/rss.xml",
    "stale",
    "bell",
  ]) {
    await assert.rejects(verify(site, sha, "0.9.0", mockSite(broken)));
  }
});

test("WebSub receives the two public changelog URLs and reports delivery errors", async () => {
  await notifyChangelog(site + "/", (url, { method, body }) => {
    assert.equal(url, "https://pubsubhubbub.appspot.com/");
    assert.equal(method, "POST");
    assert.equal(body.get("hub.mode"), "publish");
    assert.deepEqual(body.getAll("hub.url"), [
      site + "/blog/changelog/rss.xml",
      site + "/fr/blog/changelog/rss.xml",
    ]);
    return new Response(null, { status: 204 });
  });
  await assert.rejects(
    notifyChangelog(site, () => new Response(null, { status: 503 })),
    /503/,
  );
});
