/** The help center's search, over the articles of one language. */
import { type DocArticleSection, type DocArticles, sectionText } from "./docsData.ts";
import { DOC_READING_ORDER, type DocSlug } from "./docsMeta.ts";

export interface DocSearchHit {
  slug: DocSlug;
  anchor: string | null;
  title: string;
  context: string;
  score: number;
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Searches every article of a language: each word of the query must appear in the article.
 * Titles weigh more than headings, which weigh more than body text. One hit per article,
 * pointing at the section that matched best.
 */
export function searchDocs(docs: DocArticles, query: string, limit = 8): DocSearchHit[] {
  const terms = normalize(query)
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length > 0);
  if (terms.length === 0) {
    return [];
  }

  const hits: DocSearchHit[] = [];
  for (const slug of DOC_READING_ORDER) {
    const article = docs[slug];
    const head = normalize(`${article.title} ${article.summary}`);
    const sections = article.sections.map((section) => ({
      section,
      heading: normalize(section.heading),
      body: normalize(sectionText(section)),
    }));
    const everything = `${head} ${sections.map((item) => item.body).join(" ")}`;
    if (!terms.every((term) => everything.includes(term))) {
      continue;
    }

    let best: { section: DocArticleSection; score: number } | null = null;
    for (const item of sections) {
      const score = terms.reduce(
        (total, term) =>
          total + (item.heading.includes(term) ? 3 : 0) + (item.body.includes(term) ? 1 : 0),
        0,
      );
      if (score > 0 && (!best || score > best.score)) {
        best = { section: item.section, score };
      }
    }
    const titleScore = terms.reduce((total, term) => total + (head.includes(term) ? 4 : 0), 0);
    const matchedSection = best !== null && best.score >= titleScore ? best.section : null;
    hits.push({
      slug,
      anchor: matchedSection?.id ?? null,
      title: article.title,
      context: matchedSection?.heading ?? article.summary,
      score: titleScore + (best?.score ?? 0),
    });
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** A troubleshooting entry by its anchor, for the help center's common problems. */
export function troubleshootingEntry(
  docs: DocArticles,
  id: string,
): { id: string; question: string; answer: string[] } | null {
  for (const section of docs.troubleshooting.sections) {
    for (const block of section.blocks) {
      if (block.type === "qa") {
        const entry = block.items.find((item) => item.id === id);
        if (entry) {
          return entry;
        }
      }
    }
  }
  return null;
}
