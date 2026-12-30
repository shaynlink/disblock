/**
 * What the editor's search covers, as plain documents: blocks, snippets, templates,
 * placeholders and the help articles' sections, in one language. Shared by the LiliaDB
 * index and the script that exports the vocabulary of the word vectors.
 */
import { blockSnippets } from "../blocks/snippets.ts";
import { PLACEHOLDER_ENTRIES, PLACEHOLDER_GROUP_NAMES } from "../blocks/placeholders.ts";
import { templateCatalog, templateInfo } from "../blocks/templateCatalog.ts";
import { BLOCK_REFERENCE, blockReferenceLabel } from "../data/blockReference.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { type DocArticles, sectionText, stripInline } from "../data/docsData.ts";
import { DOC_READING_ORDER, type DocSlug } from "../data/docsMeta.ts";
import type { Locale } from "../i18n/locales.ts";
import { pairText, translated } from "../i18n/catalog.ts";

export type SearchKind = "block" | "snippet" | "template" | "placeholder" | "doc";

export interface SearchDocument {
  /** `<kind>:<key>`, unique across kinds. */
  id: string;
  kind: SearchKind;
  /** The block type, snippet or template id, placeholder token, or `<slug>#<anchor>`. */
  key: string;
  /** What a result shows. */
  title: string;
  /** Short text the typo-tolerant vector matches: a name, not a description. */
  name: string;
  /** Everything the full-text and meaning searches read. */
  text: string;
}

export interface DocSearchTarget {
  slug: DocSlug;
  anchor: string;
}

/** A doc document's article and anchor, from its key. */
export function docTarget(key: string): DocSearchTarget {
  const [slug, anchor = ""] = key.split("#");
  return { slug: slug as DocSlug, anchor };
}

function blockDocuments(
  locale: Locale,
  descriptions: Readonly<Record<string, string>> | null,
): SearchDocument[] {
  const copy = translated(BLOCK_REFERENCE_COPY, "blockReference", locale);
  return BLOCK_REFERENCE.map((block) => {
    const words = block.type.replaceAll("_", " ");
    return {
      id: `block:${block.type}`,
      kind: "block",
      key: block.type,
      title: blockReferenceLabel(block, locale),
      name: `${blockReferenceLabel(block, locale)} ${words}`,
      text: [
        // English names stay searchable in French: guides and videos use them.
        ...new Set([blockReferenceLabel(block, locale), block.label.en]),
        words,
        BLOCK_REFERENCE_COPY.en.categories[block.category].name,
        copy.categories[block.category].name,
        block.description,
        descriptions?.[block.type] ?? "",
      ].join("\n"),
    };
  });
}

function docDocuments(docs: DocArticles): SearchDocument[] {
  const documents: SearchDocument[] = [];
  for (const slug of DOC_READING_ORDER) {
    const article = docs[slug];
    for (const section of article.sections) {
      documents.push({
        id: `doc:${slug}#${section.id}`,
        kind: "doc",
        key: `${slug}#${section.id}`,
        title: `${article.title} · ${section.heading}`,
        name: section.heading,
        text: `${article.title}\n${sectionText(section)}`,
      });
      for (const block of section.blocks) {
        if (block.type !== "qa") {
          continue;
        }
        for (const item of block.items) {
          documents.push({
            id: `doc:${slug}#${item.id}`,
            kind: "doc",
            key: `${slug}#${item.id}`,
            title: stripInline(item.question),
            name: stripInline(item.question),
            text: [item.question, ...item.answer].map(stripInline).join("\n"),
          });
        }
      }
    }
  }
  return documents;
}

/**
 * Every searchable document in one language: block descriptions in that language when it
 * has them (English stays indexed beside them), and that language's articles.
 */
export function searchDocuments(
  locale: Locale,
  docs: DocArticles,
  translatedBlocks: Readonly<Record<string, string>> | null,
): SearchDocument[] {
  return [
    ...blockDocuments(locale, translatedBlocks),
    ...blockSnippets(locale).map((snippet): SearchDocument => ({
      id: `snippet:${snippet.id}`,
      kind: "snippet",
      key: snippet.id,
      title: snippet.title,
      name: snippet.title,
      text: [snippet.title, snippet.category, snippet.description, snippet.searchText].join("\n"),
    })),
    ...templateCatalog(locale).map((template): SearchDocument => ({
      id: `template:${template.id}`,
      kind: "template",
      key: template.id,
      title: template.name,
      name: template.name,
      text: [
        // English names stay searchable in French: guides and videos use them.
        ...new Set([template.name, templateInfo(template.id, "en").name]),
        template.category,
        template.summary,
        ...template.highlights,
      ].join("\n"),
    })),
    ...PLACEHOLDER_ENTRIES.map((entry): SearchDocument => ({
      id: `placeholder:${entry.token}`,
      kind: "placeholder",
      key: entry.token,
      title: entry.token,
      name: entry.token.replace(/[{}.:]/g, " "),
      text: [
        entry.token.replace(/[{}.:]/g, " "),
        pairText(PLACEHOLDER_GROUP_NAMES[entry.group], locale),
        pairText(entry.description, locale),
      ].join("\n"),
    })),
    ...docDocuments(docs),
  ];
}
