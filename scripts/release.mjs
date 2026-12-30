import assert from "node:assert/strict";
import { LOCALE_META, SUPPORTED_LOCALES } from "../web/src/i18n/locales.ts";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const compare = (a, b) => a.localeCompare(b, "en", { numeric: true });

function localeFlag(locale) {
  // Use the formatting region (e.g. en-GB). Latin American Spanish covers many countries.
  const region = new Intl.Locale(LOCALE_META[locale].intl).region;
  if (region === "419") return "🌎";
  assert(/^[A-Z]{2}$/.test(region), `Missing flag region for ${locale}`);
  return String.fromCodePoint(...[...region].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

// The second embed of the Disblock bot's RSS handler. Keep the slug dynamic in the editor.
export function discordLinks(slug = "{var:releaseslug}") {
  const shortNames = {
    id: "Indonesia",
    "es-ES": "Español",
    "es-419": "Español LATAM",
    "pt-BR": "Português BR",
  };
  return SUPPORTED_LOCALES.map((locale, index) => {
    const { label, routePrefix } = LOCALE_META[locale];
    const separator = index === 0 ? "" : index % 4 === 0 ? "\n" : " · ";
    return `${separator}[${localeFlag(locale)} ${shortNames[locale] ?? label}](https://disblock.org${routePrefix}/blog/${slug}/)`;
  }).join("");
}

export function checkAnnouncement({ version, en }) {
  const title = `Disblock v${version} · ${en.title}`;
  const body = `${en.summary}\n\n• ${en.changes.join("\n• ")}`;
  const links = discordLinks(`release-${version.replaceAll(".", "-")}`);
  const total = title.length + body.length + "Read the release notes".length + links.length;
  assert(title.length <= 256, "Discord release title exceeds 256 characters");
  assert(body.length <= 4096, "Discord release notes exceed 4096 characters");
  assert(links.length <= 4096, "Discord article links exceed 4096 characters");
  assert(total <= 6000, "Discord announcement exceeds 6000 characters across both embeds");
}

export function validate(entries) {
  assert(Array.isArray(entries) && entries.length, "Missing release notes");
  let previous;
  for (const { version, en, fr } of entries) {
    assert(typeof version === "string" && semver.test(version), "Expected MAJOR.MINOR.PATCH");
    assert(!previous || compare(previous, version) > 0, "Versions must be unique and newest first");
    previous = version;
    for (const notes of [en, fr]) {
      assert(
        notes && Array.isArray(notes.changes) && notes.changes.length,
        `Missing notes for ${version}`,
      );
      for (const line of [notes.title, notes.summary, ...notes.changes]) {
        assert(
          typeof line === "string" && line.trim() && !/[\r\n]/.test(line),
          `Invalid line in ${version}`,
        );
      }
      assert(
        notes.summary.length > 30 && notes.summary.length <= 160,
        "Summary must be 31–160 characters",
      );
    }
    assert.equal(en.changes.length, fr.changes.length, "Translate every change");
  }
}

export function bump(version, level) {
  const part = ["major", "minor", "patch"].indexOf(level);
  assert(part !== -1, "Usage: pnpm release:prepare <major|minor|patch> <notes.json>");
  return version
    .split(".")
    .map((n, i) => (i < part ? n : i === part ? BigInt(n) + 1n : 0))
    .join(".");
}

function markdown(notes) {
  return [
    `### ${notes.title}`,
    notes.summary,
    notes.changes.map((line) => `- ${line}`).join("\n"),
  ].join("\n\n");
}

export function changelog(source, entries) {
  const section = /<!-- releases:start -->[^]*?<!-- releases:end -->/;
  assert(section.test(source), "Missing changelog markers");
  const body = entries.map(({ version, en }) => `## [${version}]\n\n${markdown(en)}`).join("\n\n");
  return source.replace(
    section,
    () => `<!-- releases:start -->\n\n${body}\n\n<!-- releases:end -->`,
  );
}

// A rollback must use the exact original commit. A fresh SHA requires fresh notes.
export function plan(entries, published, sha, tagCommit, notesAt) {
  const current = entries[0].version;
  const dates = {};
  for (const { tag_name: tag, published_at, draft, prerelease } of published) {
    if (tag === `v${current}`) assert(!draft && !prerelease, "Release already reserved");
    if (draft || prerelease || !tag.startsWith("v") || !semver.test(tag.slice(1))) continue;
    const version = tag.slice(1);
    dates[version] = published_at;
  }
  const pending = !dates[current];
  if (pending) {
    assert(
      Object.keys(dates).every((v) => compare(current, v) > 0),
      "Cannot release an older version",
    );
    assert(!tagCommit(`v${current}`), "Tag already exists without a published release");
  } else {
    assert.equal(
      tagCommit(`v${current}`),
      sha,
      "Version already released on another SHA. Bump the version",
    );
  }
  const history = pending ? entries.slice(1) : entries;
  const expected = Object.keys(dates)
    .filter((v) => compare(v, current) <= 0)
    .sort((a, b) => compare(b, a));
  assert.deepEqual(
    history.map((entry) => entry.version),
    expected,
    "Missing or unpublished release in history",
  );
  if (history.length) {
    assert.deepEqual(history, notesAt(`v${history[0].version}`), "Published notes are immutable");
  }
  return { current, pending, dates };
}

function main(command) {
  const entries = JSON.parse(readFileSync("releases.json", "utf8"));
  validate(entries);
  if (command === "prepare") {
    const version = bump(entries[0].version, process.argv[3]);
    const { en, fr } = JSON.parse(readFileSync(process.argv[4], "utf8"));
    entries.unshift({ version, en, fr });
    validate(entries);
  }
  if (command === "discord-links") return console.log(discordLinks());
  checkAnnouncement(entries[0]);
  const source = readFileSync("CHANGELOG.md", "utf8");
  const next = changelog(source, entries);
  if (command === "prepare") {
    writeFileSync("releases.json", JSON.stringify(entries, null, 2) + "\n");
    console.log(`Prepared v${entries[0].version}`);
  }
  if (command === "sync" || command === "prepare") return writeFileSync("CHANGELOG.md", next);
  assert(source === next, "Run pnpm release:sync");
  if (command === "check") return;

  assert(["plan", "publish"].includes(command), "Unknown action");
  const run = (binary, ...args) =>
    execFileSync(binary, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }).trim();
  const sha = run("git", "rev-parse", "HEAD");
  assert.equal(sha, process.env.RELEASE_VERSION);
  const repo = process.env.GITHUB_REPOSITORY;
  const releases = JSON.parse(
    run("gh", "api", "--paginate", "--slurp", `repos/${repo}/releases?per_page=100`),
  ).flat();
  const { current, pending, dates } = plan(
    entries,
    releases,
    sha,
    (tag) =>
      run("git", "tag", "--list", tag) && run("git", "rev-parse", `refs/tags/${tag}^{commit}`),
    (tag) => JSON.parse(run("git", "show", `refs/tags/${tag}:releases.json`)),
  );
  if (command === "plan") {
    const final = pending ? { ...dates, [current]: new Date().toISOString() } : dates;
    console.log(
      `version=${current}\npending=${pending}\ndates=${JSON.stringify(dates)}\nfinal=${JSON.stringify(final)}`,
    );
  } else if (command === "publish") {
    if (!pending) return;
    const { en, fr } = entries[0];
    const site = process.env.SITE_URL.replace(/\/+$/, "");
    const path = `blog/release-${current.replaceAll(".", "-")}/`;
    const notes = `${markdown(en)}\n\n[Blog](${site}/${path})\n\n${markdown(fr)}\n\n[Blog FR](${site}/fr/${path})`;
    console.log(
      run(
        "gh",
        "release",
        "create",
        `v${current}`,
        "--target",
        sha,
        "--title",
        `Disblock v${current}`,
        "--notes",
        notes,
      ),
    );
  }
}

if (import.meta.main) main(process.argv[2]);
