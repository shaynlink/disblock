/** `/.well-known/search`: the public site's search for assistants, answered in Markdown. */
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "../src/i18n/locales.ts";
import {
  type IndexedPage,
  type SiteSearch,
  type SiteSearchHit,
  siteSearch,
  siteSearchIndexPath,
} from "../src/search/siteSearch.ts";

export const SEARCH_PATH = "/.well-known/search";

const LANGUAGES: readonly string[] = SUPPORTED_LOCALES;
const MAX_QUERY_LENGTH = 300;
const MAX_EXCERPT_LENGTH = 700;

/** The indexes this isolate has read. A deploy starts new isolates, so they never go stale. */
const indexes = new Map<string, SiteSearch>();

function markdown(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(`${body}\n`, {
    status,
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": status === 200 ? "public, max-age=300" : "no-store",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
      ...headers,
    },
  });
}

async function readIndex(
  language: string,
  origin: string,
  assets: Fetcher,
): Promise<SiteSearch | null> {
  const known = indexes.get(language);
  if (known) {
    return known;
  }
  const response = await assets.fetch(new URL(siteSearchIndexPath(language), origin));
  if (!response.ok) {
    return null;
  }
  const index = siteSearch(await response.json<IndexedPage[]>());
  indexes.set(language, index);
  return index;
}

function excerpt(text: string): string {
  if (text.length <= MAX_EXCERPT_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_EXCERPT_LENGTH).replace(/\s+\S*$/, "")}…`;
}

function result(hit: SiteSearchHit, origin: string): string {
  const title = hit.heading ? `${hit.title} — ${hit.heading}` : hit.title;
  return `## ${title}\n\nSource: ${origin}${hit.path}\n\n${excerpt(hit.text)}`;
}

export async function answerSearch(request: Request, url: URL, assets: Fetcher): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return markdown("# Method not allowed\n\nSend a GET request.", 405, { allow: "GET, HEAD" });
  }
  const query = url.searchParams.get("q")?.trim().slice(0, MAX_QUERY_LENGTH);
  const language = url.searchParams.get("lang") ?? DEFAULT_LOCALE;
  if (!query || !LANGUAGES.includes(language)) {
    return markdown(
      `# Bad request\n\nSend the words to look for in \`q\`, and optionally \`lang\`: ${LANGUAGES.join(", ")}. For example: ${url.origin}${SEARCH_PATH}?q=ticket+button`,
      400,
    );
  }
  const index = await readIndex(language, url.origin, assets);
  if (!index) {
    return markdown("# Search unavailable\n\nTry again in a minute.", 503, { "retry-after": "60" });
  }
  const hits = index.search(query);
  const body =
    hits.length > 0
      ? hits.map((hit) => result(hit, url.origin)).join("\n\n")
      : `Nothing on the site holds these words. Every page is listed in ${url.origin}/llms.txt.`;
  return markdown(`# Search results\n\n${body}`);
}
