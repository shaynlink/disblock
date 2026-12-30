import { describe, expect, it } from "vite-plus/test";
import type { Catalog } from "./catalog.ts";
import type { SourceText } from "./extract.ts";
import { messageArguments, messageChoices } from "./format.ts";
import { LOCALE_META, TRANSLATED_LOCALES, type TranslatedLocale } from "./locales.ts";

const SOURCES = Object.fromEntries(
  Object.entries(
    import.meta.glob<Record<string, SourceText>>("./source/*.json", {
      eager: true,
      import: "default",
    }),
  ).map(([file, sources]) => [file.slice("./source/".length, -".json".length), sources]),
);

const CATALOGS = import.meta.glob<Catalog>(["./*/*.json", "!./source/*.json"], {
  eager: true,
  import: "default",
});

const DOMAINS = Object.keys(SOURCES).sort();

/** What a translation must keep of its English, in any order. */
function kept(text: string): Record<string, string[]> {
  const all = (pattern: RegExp) => [...text.matchAll(pattern)].map(([match]) => match).sort();
  return {
    links: all(/\]\([^)\s]+\)/g),
    // A span opened by two backticks may hold one, as in Markdown.
    code: all(/(?<!`)(`+)(?!`).+?(?<!`)\1(?!`)/g),
    blocks: all(/\[\[\w+:/g),
    bold: [String(all(/\*\*/g).length % 2)],
    discord: all(/<(?:t|@|#|:)[^>\s]*>/g),
  };
}

/** The plural categories a language's numbers fall in, such as `one` and `other` in English. */
function pluralCategories(locale: TranslatedLocale): Set<string> {
  return new Set(new Intl.PluralRules(LOCALE_META[locale].intl).resolvedOptions().pluralCategories);
}

/** What is wrong with a translation of `en`, or null. */
function problem(en: string, translation: unknown, locale: TranslatedLocale): string | null {
  if (typeof translation !== "string" || translation.trim() === "") {
    return "is empty";
  }
  const wanted = messageArguments(en);
  const given = messageArguments(translation);
  if (String(given) !== String(wanted)) {
    return `takes {${given.join("}, {")}} instead of {${wanted.join("}, {")}}`;
  }
  const choices = messageChoices(en);
  for (const [name, choice] of messageChoices(translation)) {
    const source = choices.get(name);
    if (!source || source.kind !== choice.kind) {
      return `chooses on {${name}} differently`;
    }
    if (
      choice.kind === "select" &&
      String([...choice.options].sort()) !== String([...source.options].sort())
    ) {
      return `offers ${choice.options.join(", ")} for {${name}} instead of ${source.options.join(", ")}`;
    }
    if (choice.kind === "plural") {
      const categories = pluralCategories(locale);
      const unknown = choice.options.filter(
        (option) => !option.startsWith("=") && !categories.has(option),
      );
      if (unknown.length > 0) {
        return `uses ${unknown.join(", ")}, which ${locale} has no plural for`;
      }
    }
  }
  const before = kept(en);
  const after = kept(translation);
  for (const [what, items] of Object.entries(before)) {
    if (String(after[what]) !== String(items)) {
      return `changes its ${what}: ${String(after[what])} instead of ${String(items)}`;
    }
  }
  return null;
}

describe.each(TRANSLATED_LOCALES)("%s", (locale) => {
  it.each(DOMAINS)("translates every text of %s", (domain) => {
    const sources = SOURCES[domain]!;
    const catalog = CATALOGS[`./${locale}/${domain}.json`] ?? {};
    expect({
      missing: Object.keys(sources).filter((key) => !Object.hasOwn(catalog, key)),
      unknown: Object.keys(catalog).filter((key) => !Object.hasOwn(sources, key)),
    }).toEqual({ missing: [], unknown: [] });
  });

  it.each(DOMAINS)("keeps the values, links and code of %s", (domain) => {
    const catalog = CATALOGS[`./${locale}/${domain}.json`] ?? {};
    const problems = Object.entries(SOURCES[domain]!).flatMap(([key, source]) => {
      if (!Object.hasOwn(catalog, key)) {
        return [];
      }
      const found = problem(source.en, catalog[key], locale);
      return found ? [`${key} ${found}`] : [];
    });
    expect(problems).toEqual([]);
  });
});

describe("the translated languages", () => {
  it("have no file but for a domain of the code", () => {
    const files = Object.keys(CATALOGS).map((file) => file.split("/").slice(1).join("/"));
    expect(
      files.filter((file) => {
        const [locale, name] = file.split("/");
        return (
          !TRANSLATED_LOCALES.includes(locale as TranslatedLocale) ||
          !DOMAINS.includes(name!.replace(/\.json$/, ""))
        );
      }),
    ).toEqual([]);
  });
});
