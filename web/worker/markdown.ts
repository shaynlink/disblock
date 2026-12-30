/** Content negotiation between the HTML and the Markdown the build writes for each page. */

/** The weight `accept` gives the first of `types` it names; null when it names none. */
function weight(accept: string, types: readonly string[]): number | null {
  const weights = new Map(
    accept.split(",").map((range) => {
      const [type, ...parameters] = range.split(";").map((part) => part.trim().toLowerCase());
      const quality = parameters.find((parameter) => parameter.startsWith("q="));
      return [type, quality ? Number(quality.slice(2)) || 0 : 1] as const;
    }),
  );
  const named = types.find((type) => weights.has(type));
  return named === undefined ? null : (weights.get(named) ?? null);
}

/**
 * Whether a request asks for Markdown by name, and for HTML no more than that. A browser
 * never names it, so a page stays HTML for everyone who does not ask.
 */
export function prefersMarkdown(accept: string | null): boolean {
  const markdown = accept ? weight(accept, ["text/markdown"]) : null;
  if (!accept || !markdown) {
    return false;
  }
  return markdown >= (weight(accept, ["text/html", "text/*", "*/*"]) ?? 0);
}

/** A path that names a page or a view of the app: it holds no name of a file or a document. */
export function isPagePath(pathname: string): boolean {
  return !/\.[^/]*$/.test(pathname) && !pathname.startsWith("/.well-known/");
}

const MARKDOWN_FILE = "index.md";

/** The Markdown file of the page at `pathname`, with or without its final slash. */
export function markdownPath(pathname: string): string {
  return `${pathname.replace(/\/$/, "")}/${MARKDOWN_FILE}`;
}

/** The page a Markdown file is the version of, or null for another file. */
export function pageOfMarkdown(pathname: string): string | null {
  return pathname.endsWith(`/${MARKDOWN_FILE}`) ? pathname.slice(0, -MARKDOWN_FILE.length) : null;
}
