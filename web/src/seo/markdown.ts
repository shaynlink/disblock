/**
 * The Markdown version of every public page, for assistants: the build writes it next to
 * the page's HTML, and the Worker answers with it when a request prefers `text/markdown`.
 * It comes from the prerendered HTML, so both say the same thing. An element with
 * `data-markdown="skip"` is left out of it.
 */
import { htmlToMarkdown } from "mdream";
import { type PublicPageKind, localeUrl, publicRoutePath } from "../data/publicRoutes.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { type IndexedPage, markdownSections } from "../search/siteSearch.ts";
import { AGENT_SEARCH_DOCUMENTATION, AGENT_SEARCH_INSTRUCTIONS, agentSearchUrl } from "./agents.ts";
import { isIndexablePage, pageFilePath, publicPageEntries } from "./build.ts";
import { publicPageSeo } from "./pages.ts";

/** What only works with a pointer, or only shows on screen. */
const SCREEN_ONLY = [
  '[data-markdown="skip"]',
  '[aria-hidden="true"]',
  '[role="log"]',
  "button",
  "form",
  "input",
  "nav",
  "select",
  "svg",
  "textarea",
];

/** Markdown has no folded question and no list of terms: they become headings and lists. */
const MARKDOWN_TAGS = { details: "div", summary: "h3", dl: "ul" };
const TERM = /<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g;

/** Neighbours that only CSS sets apart, such as a name and its "Pro" badge. */
const TOUCHING_INLINE =
  /(<\/(?:a|code|h[1-6]|p|span|strong|time)>)(?=<(?:a|code|span|time)\b)|(<\/span>)(?=\p{Lu})/gu;

const LINK = /<a\b[^>]*>[\s\S]*?<\/a>/g;
const BLOCK_TAG = /<(\/?)(?:div|h[1-6]|p)\b[^>]*>/g;

/** Where the build writes a page's Markdown, relative to `dist/`: `fr/pricing/index.md`. */
export function markdownFilePath(locale: Locale, page: PublicPageKind): string {
  return pageFilePath(locale, page).replace(/\.html$/, ".md");
}

/** The content of a page's document as Markdown, without the site's header and footer. */
export function documentMarkdown(html: string, siteUrl: string): string {
  const main = /<main\b[\s\S]*<\/main>/.exec(html)?.[0];
  if (!main) {
    throw new Error("The page has no <main> to turn into Markdown");
  }
  const spaced = main
    .replace(TOUCHING_INLINE, "$& ")
    .replace(TERM, "<li><strong>$1</strong>: $2</li>")
    // A card that is a link holds blocks, which a Markdown link cannot.
    .replace(LINK, (link) => link.replace(BLOCK_TAG, " <$1span>"));
  return htmlToMarkdown(spaced, {
    origin: siteUrl,
    filter: { exclude: SCREEN_ONLY },
    tagOverrides: MARKDOWN_TAGS,
    // Links to the parts left out.
    clean: { fragments: true },
  }).trim();
}

/** A page's Markdown file: what the head of its HTML says, then its content. */
export function pageMarkdown(
  html: string,
  siteUrl: string,
  locale: Locale,
  page: PublicPageKind,
): string {
  const seo = publicPageSeo(locale, page);
  // JSON strings are YAML strings.
  const field = (name: string, value: string) => `${name}: ${JSON.stringify(value)}`;
  return [
    "---",
    field("title", seo.title),
    field("description", seo.description),
    field("url", localeUrl(siteUrl, locale, page)),
    field("language", LOCALE_META[locale].htmlLang),
    "agent:",
    `  ${field("instructions", AGENT_SEARCH_INSTRUCTIONS)}`,
    `  ${field("endpoint", agentSearchUrl(siteUrl, locale))}`,
    `  ${field("method", "GET")}`,
    `  ${field("documentation", AGENT_SEARCH_DOCUMENTATION)}`,
    "---",
    "",
    documentMarkdown(html, siteUrl),
    "",
  ].join("\n");
}

/** The index of a language's pages that the Worker searches, from their Markdown files. */
export function siteSearchIndex(
  locale: Locale,
  markdownOf: (locale: Locale, page: PublicPageKind) => string,
): string {
  const pages = publicPageEntries()
    .filter((entry) => entry.locale === locale && isIndexablePage(entry.page))
    .map(({ page }): IndexedPage => {
      const content = markdownOf(locale, page).replace(/^---\n[\s\S]*?\n---\n/, "");
      return {
        path: publicRoutePath(locale, page),
        title: publicPageSeo(locale, page).title,
        sections: markdownSections(content),
      };
    });
  return JSON.stringify(pages);
}
