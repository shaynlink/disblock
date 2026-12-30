import { setTimeout as sleep } from "node:timers/promises";
import { CHANGELOG_FEEDS, WEBSUB_HUB } from "../web/src/data/changelogFeed.ts";

// Publish both public URLs in one WebSub request. The hub fetches the verified feeds.
export async function notifyChangelog(site, request = fetch) {
  const { origin, protocol } = new URL(site);
  if (protocol !== "https:") throw new Error("Expected an HTTPS site");
  const body = new URLSearchParams({ "hub.mode": "publish" });
  for (const path of Object.values(CHANGELOG_FEEDS)) body.append("hub.url", origin + path);
  const response = await request(WEBSUB_HUB, {
    method: "POST",
    body,
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`WebSub hub returned HTTP ${response.status}`);
}

if (import.meta.main) {
  for (let attempt = 1; ; attempt++) {
    try {
      await notifyChangelog(process.env.SITE_URL);
      break;
    } catch (error) {
      if (attempt === 3) throw error;
      console.warn(error.message);
      await sleep(5000);
    }
  }
}
