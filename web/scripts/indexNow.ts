/**
 * Tells IndexNow (Bing, DuckDuckGo, Yandex…) which public pages a deployment changed:
 *
 *   node scripts/indexNow.ts <sitemap before> <sitemap after>
 *
 * Cloudflare's Crawler Hints do the same for a site it only caches, but send nothing for an
 * address a Worker answers, as ours does for every page.
 */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

/** Proves that we own the site: `public/<key>.txt` serves it. It is public, not a secret. */
export const INDEX_NOW_KEY = "c01d41fd7701a502f783577887be4d64";

const ENDPOINT = "https://api.indexnow.org/indexnow";

/** Each address of a sitemap, with the date it last changed. */
export function sitemapEntries(xml: string): Map<string, string> {
  return new Map(
    [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].flatMap(([, entry = ""]) => {
      const address = /<loc>([^<]+)<\/loc>/.exec(entry)?.[1];
      return address ? [[address, /<lastmod>([^<]+)<\/lastmod>/.exec(entry)?.[1] ?? ""]] : [];
    }),
  );
}

/** The addresses that are new, changed or gone between two sitemaps. */
export function changedAddresses(before: string, after: string): string[] {
  const old = sitemapEntries(before);
  const current = sitemapEntries(after);
  return [
    ...[...current].filter(([address, date]) => old.get(address) !== date),
    ...[...old].filter(([address]) => !current.has(address)),
  ].map(([address]) => address);
}

/** The body IndexNow expects for addresses of one site. */
export function submission(addresses: readonly string[]): {
  host: string;
  key: string;
  keyLocation: string;
  urlList: readonly string[];
} {
  const { host, origin } = new URL(addresses[0]!);
  return {
    host,
    key: INDEX_NOW_KEY,
    keyLocation: `${origin}/${INDEX_NOW_KEY}.txt`,
    urlList: addresses,
  };
}

async function main([before, after]: string[]): Promise<void> {
  if (!before || !after) {
    throw new Error("Usage: node scripts/indexNow.ts <sitemap before> <sitemap after>");
  }
  const addresses = changedAddresses(await readFile(before, "utf8"), await readFile(after, "utf8"));
  if (addresses.length === 0) {
    console.log("No public page changed: nothing to submit.");
    return;
  }
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(submission(addresses)),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`IndexNow answered ${response.status}: ${await response.text()}`);
  }
  console.log(`Submitted ${addresses.length} pages to IndexNow (${response.status}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
