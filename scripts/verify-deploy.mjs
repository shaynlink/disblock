import { LOCALE_META, SUPPORTED_LOCALES } from "../web/src/i18n/locales.ts";
import { CHANGELOG_FEEDS, WEBSUB_HUB } from "../web/src/data/changelogFeed.ts";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";

export async function verify(site, revision, version, request = fetch) {
  assert.match(revision, /^[a-f0-9]{40}$/);
  const origin = new URL(site).origin;
  async function get(path) {
    const response = await request(`${origin}${path}?check=${revision}`, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(response.status, 200, `${path} returned ${response.status}`);
    return response;
  }
  const health = await get("/api/health");
  assert.equal(health.headers.get("x-disblock-revision"), revision, "Unexpected API revision");
  assert.equal(await health.text(), "ok");
  async function checkLocale(locale) {
    const { routePrefix: prefix, htmlLang } = LOCALE_META[locale];
    const blog = `${prefix}/blog/`;
    const path = version ? `${blog}release-${version.replaceAll(".", "-")}/` : blog;
    const html = await (await get(path)).text();
    assert(
      html.includes(`name="disblock-revision" content="${revision}"`),
      `Wrong build at ${path}`,
    );
    assert(html.includes(`rel="canonical" href="${origin}${path}"`), `Wrong page at ${path}`);
    if (version) {
      assert(
        html.includes(`name="disblock-version" content="${version}"`),
        `Wrong release at ${path}`,
      );
      const openingTag = html.match(/<html\b[^>]*>/i)?.[0];
      assert(openingTag?.includes(` lang="${htmlLang}"`), `Wrong language at ${path}`);
      // Discord links to every translation. Only the two source languages have their own feed.
      const feed = CHANGELOG_FEEDS[locale];
      if (!feed) return;
      const index = await (await get(blog)).text();
      assert(index.includes(`href="${path}"`), `Missing release in ${blog}`);
      const rss = await (await get(`${blog}rss.xml`)).text();
      assert(rss.includes(`<link>${origin}${path}</link>`), `Missing release in ${blog}rss.xml`);
      const response = await get(feed);
      assert.match(response.headers.get("content-type") ?? "", /^application\/rss\+xml\b/i);
      assert.equal(
        response.headers.get("x-disblock-version"),
        version,
        `Wrong bell version at ${feed}`,
      );
      const xml = await response.text();
      assert(xml.includes(`href="${origin}${feed}" rel="self"`), `Wrong feed at ${feed}`);
      assert(xml.includes(`href="${WEBSUB_HUB}" rel="hub"`), `No WebSub hub at ${feed}`);
      const latest = xml.match(/<item>([\s\S]*?)<\/item>/)?.[1];
      assert(latest?.includes(`<link>${origin}${path}</link>`), `Stale release at ${feed}`);
    }
  }

  const locales = version ? SUPPORTED_LOCALES : Object.keys(CHANGELOG_FEEDS);
  for (let i = 0; i < locales.length; i += 4) {
    await Promise.all(locales.slice(i, i + 4).map(checkLocale));
  }
}

if (import.meta.main) {
  for (let attempt = 1; ; attempt++) {
    try {
      await verify(process.env.SITE_URL, process.env.RELEASE_VERSION, process.env.PRODUCT_VERSION);
      break;
    } catch (error) {
      if (attempt === 7) throw error;
      console.warn(error.message);
      await sleep(5000);
    }
  }
}
