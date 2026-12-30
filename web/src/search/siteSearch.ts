/**
 * The search of the public site for assistants. The build cuts every page's Markdown into
 * sections, one file per language; the Worker reads that file and answers
 * `/.well-known/search`.
 */
import { normalizeSearchText, searchTerms } from "../data/searchText.ts";

/** A page as the build writes it in the index. */
export interface IndexedPage {
  path: string;
  title: string;
  /** What each heading of the page introduces. The first one holds the page's opening. */
  sections: Array<{ heading: string | null; text: string }>;
}

export interface SiteSearchHit {
  path: string;
  title: string;
  heading: string | null;
  text: string;
}

export interface SiteSearch {
  search: (query: string) => SiteSearchHit[];
}

const MAX_HITS = 8;
/** One page never fills the answer. */
const MAX_HITS_PER_PAGE = 2;
/** Words read in a query: more than a question holds. */
const MAX_TERMS = 16;
/** A page's title counts for its opening, and less for each part that may be about more. */
const TITLE_WEIGHT = 5;
const TITLE_WEIGHT_IN_PARTS = 1.5;
const HEADING_WEIGHT = 4;
/** How much each more mention in the text adds: less and less, as in BM25. */
const TEXT_SATURATION = 1.5;

/** Words of a question that say nothing of its subject, in English and French. */
const QUESTION_WORDS = new Set(
  (
    "a an and are can do does for from how i in is it make my of on or that the to what when where which why with you " +
    "au aux avec ce comment dans de des du en est et faire je la le les ma mes mon ou par pour pourquoi quand que quel quelle qui sur un une vous"
  ).split(" "),
);

/** A text as the search compares it: its words, each after one space. */
function comparable(text: string): string {
  const words = normalizeSearchText(text).normalize("NFC");
  return ` ${words.replace(/[^\p{L}\p{M}\p{N}_]+/gu, " ")}`;
}

/** The scripts that put no space between words. */
const UNSPACED = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/u;
const WORDS = new Intl.Segmenter(undefined, { granularity: "word" });

/** The words of a run of letters written without spaces. */
function unspacedWords(text: string): string[] {
  return [...WORDS.segment(text)].map(({ segment }) => segment);
}

/**
 * The beginnings of words to look for, or whole words anywhere for a language that does not
 * space them. A query made of question words keeps them all.
 */
function queryTerms(query: string): string[] {
  const words = comparable(query).split(" ").filter(Boolean);
  const subject = words.filter((word) => !QUESTION_WORDS.has(word));
  const terms = (subject.length > 0 ? subject : words).flatMap((word) =>
    UNSPACED.test(word) ? unspacedWords(word) : searchTerms(word).map((term) => ` ${term}`),
  );
  return [...new Set(terms)].slice(0, MAX_TERMS);
}

/** Where the build writes the index of a language, and where the Worker reads it. */
export function siteSearchIndexPath(locale: string): string {
  return `/search/${locale}.json`;
}

/** The sections of a page's Markdown, cut at its headings. */
export function markdownSections(markdown: string): IndexedPage["sections"] {
  const sections: Array<{ heading: string | null; lines: string[] }> = [
    { heading: null, lines: [] },
  ];
  let inCode = false;
  for (const line of markdown.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      inCode = !inCode;
    }
    const heading = inCode ? null : /^#{2,3} (.+)$/.exec(line)?.[1];
    if (heading) {
      sections.push({ heading, lines: [] });
    } else if (inCode || !line.startsWith("# ")) {
      sections.at(-1)?.lines.push(line);
    }
  }
  return sections
    .map(({ heading, lines }) => ({ heading, text: lines.join("\n").trim() }))
    .filter(({ text }) => text.length > 0);
}

function occurrences(text: string, term: string): number {
  let count = 0;
  for (let at = text.indexOf(term); at !== -1; at = text.indexOf(term, at + term.length)) {
    count += 1;
  }
  return count;
}

/**
 * Ranks sections by the words of the query they hold. A word found in few sections weighs
 * more than one found everywhere.
 */
export function siteSearch(pages: readonly IndexedPage[]): SiteSearch {
  const sections = pages.flatMap((page) =>
    page.sections.map(({ heading, text }, index) => ({
      hit: { path: page.path, title: page.title, heading, text },
      title: comparable(page.title),
      titleWeight: index === 0 ? TITLE_WEIGHT : TITLE_WEIGHT_IN_PARTS,
      heading: comparable(heading ?? ""),
      text: comparable(text),
    })),
  );

  return {
    search(query) {
      const scores = sections.map(() => 0);
      for (const term of queryTerms(query)) {
        const found = sections.map((section) => {
          const mentions = occurrences(section.text, term);
          return (
            (section.title.includes(term) ? section.titleWeight : 0) +
            (section.heading.includes(term) ? HEADING_WEIGHT : 0) +
            (mentions * (TEXT_SATURATION + 1)) / (mentions + TEXT_SATURATION)
          );
        });
        const holding = found.filter((score) => score > 0).length;
        const rarity = Math.log(1 + (sections.length - holding + 0.5) / (holding + 0.5));
        found.forEach((score, index) => {
          scores[index] += score * rarity;
        });
      }

      const perPage = new Map<string, number>();
      return scores
        .map((score, index) => ({ score, hit: sections[index].hit }))
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score)
        .filter(({ hit }) => {
          const taken = perPage.get(hit.path) ?? 0;
          perPage.set(hit.path, taken + 1);
          return taken < MAX_HITS_PER_PAGE;
        })
        .slice(0, MAX_HITS)
        .map(({ hit }) => hit);
    },
  };
}
