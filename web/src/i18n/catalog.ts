/**
 * The texts of the translated languages, in `src/i18n/<code>/<domain>.json`. A language's
 * files load when it is picked; until then its texts read in English.
 */
import type { Locale, SourceLocale, TranslatedLocale } from "./locales.ts";
import { type MessageValue, type MessageValues, format } from "./format.ts";

export type Catalog = Readonly<Record<string, string>>;

/** English and French, written in the code, from which the other languages are translated. */
export type SourceCopy<T> = Readonly<Record<SourceLocale, T>>;

/** A text written in both languages of the code, translated like a `say` text. */
export type Pair = Readonly<Record<SourceLocale, string>>;

const FILES = import.meta.glob<Catalog>(["./*/*.json", "!./source/*.json"], { import: "default" });

/** The long reads, loaded with the page that shows them rather than with the language. */
export const PAGE_DOMAINS = ["docs", "blog", "tools", "templates"] as const;

const LOADED = new Map<string, Catalog>();
const READY = new Set<Locale>(["en", "fr"]);

function fileOf(locale: TranslatedLocale, domain: string): string {
  return `./${locale}/${domain}.json`;
}

async function load(file: string): Promise<void> {
  const loader = FILES[file];
  if (!LOADED.has(file) && loader) {
    LOADED.set(file, await loader());
  }
}

const LOADING = new Map<Locale, Promise<void>>();

/** Loads a language's texts, but for its long reads, once. English and French have none to load. */
export function loadLocale(locale: Locale): Promise<void> {
  let loading = LOADING.get(locale);
  if (!loading) {
    loading = loadFiles(locale);
    LOADING.set(locale, loading);
  }
  return loading;
}

/** Whether a language's texts are loaded, so it can be shown without waiting. */
export function localeLoaded(locale: Locale): boolean {
  return READY.has(locale);
}

async function loadFiles(locale: Locale): Promise<void> {
  if (locale === "en" || locale === "fr") {
    return;
  }
  const prefix = `./${locale}/`;
  const pages = new Set<string>(PAGE_DOMAINS.map((domain) => fileOf(locale, domain)));
  await Promise.all(
    Object.keys(FILES)
      .filter((file) => file.startsWith(prefix) && !pages.has(file))
      .map(load),
  );
  READY.add(locale);
}

/**
 * A value built in each language on first use, such as the templates with their texts. It is
 * kept once the language's texts are loaded; before, it is built again each time.
 */
export function inEachLocale<T>(build: (locale: Locale) => T): (locale: Locale) => T {
  const built = new Map<Locale, T>();
  return (locale) => {
    const done = built.get(locale);
    if (done !== undefined) {
      return done;
    }
    const value = build(locale);
    if (READY.has(locale)) {
      built.set(locale, value);
    }
    return value;
  };
}

export type PageDomain = (typeof PAGE_DOMAINS)[number];

/** Loads one of a language's long reads. */
export async function loadPageCatalog(locale: TranslatedLocale, domain: PageDomain): Promise<void> {
  await load(fileOf(locale, domain));
}

/** Every text of a loaded file, such as the blocks' descriptions keyed by block type. */
export function catalogEntries(locale: TranslatedLocale, domain: string): Record<string, string> {
  return { ...LOADED.get(fileOf(locale, domain)) };
}

/**
 * A long read, such as the documentation, loaded once per language and read with `use`.
 * English and French load their own module; another language loads the English one and its
 * translations, which replace the English texts.
 */
export function longRead<T>(
  sources: SourceCopy<() => Promise<T>>,
  domain: PageDomain,
): (locale: Locale) => Promise<T> {
  const loaded = new Map<Locale, Promise<T>>();
  return (locale) => {
    let promise = loaded.get(locale);
    if (!promise) {
      promise =
        locale === "en" || locale === "fr"
          ? sources[locale]()
          : Promise.all([sources.en(), load(fileOf(locale, domain))]).then(([english]) =>
              overlay(english, domain, locale),
            );
      loaded.set(locale, promise);
    }
    return promise;
  };
}

/** The files a long read in a language is made of, as the bundle names a chunk's module. */
export function longReadFiles(
  files: SourceCopy<string>,
  domain: PageDomain,
  locale: Locale,
): string[] {
  return locale === "en" || locale === "fr"
    ? [files[locale]]
    : [files.en, `src/i18n/${locale}/${domain}.json`];
}

/** Every language's files at once, for the build and the tests. */
export function registerCatalogs(files: Readonly<Record<string, Catalog>>): void {
  for (const [file, catalog] of Object.entries(files)) {
    LOADED.set(file, catalog);
    const locale = file.split("/")[1] as Locale;
    READY.add(locale);
    LOADING.set(locale, Promise.resolve());
  }
}

/** A translated text, or undefined when its language's file is not loaded or misses it. */
export function catalogText(
  locale: TranslatedLocale,
  domain: string,
  key: string,
): string | undefined {
  return LOADED.get(fileOf(locale, domain))?.[key];
}

/** A text of the code, in a language: its English is its key in that language's `texts.json`. */
export function sayText(
  locale: Locale,
  en: string,
  fr: string,
  values: MessageValues | undefined,
): string {
  const message =
    locale === "en" ? en : locale === "fr" ? fr : (catalogText(locale, "texts", en) ?? en);
  return values ? format(message, values, locale) : message;
}

/** A text written as an `{ en, fr }` pair, in a language. */
export function pairText(pair: Pair, locale: Locale): string {
  return sayText(locale, pair.en, pair.fr, undefined);
}

/** What a text with values of a copy object is written as: its message and its values' names. */
export interface MessageSource {
  readonly text: string;
  readonly params: readonly string[];
}

const SOURCES = new WeakMap<object, MessageSource>();

/** A text of a copy object that takes values, as a function of them. */
export type MessageFunction<P extends readonly string[]> = (
  ...args: { [K in keyof P]: MessageValue }
) => string;

function messageIn(locale: SourceLocale) {
  return <const P extends readonly string[]>(text: string, ...params: P): MessageFunction<P> => {
    const fn = (...args: readonly MessageValue[]) =>
      format(text, Object.fromEntries(params.map((name, index) => [name, args[index]!])), locale);
    SOURCES.set(fn, { text, params });
    return fn as MessageFunction<P>;
  };
}

/**
 * A text of a copy object that takes values, written as an ICU message whose values are named
 * in order: `message.en("{count, plural, one {# bot} other {# bots}}", "count")` is a function
 * of `count`. Another language translates the message, keyed `path(count)`.
 */
export const message = { en: messageIn("en"), fr: messageIn("fr") } as const;

/** A value of a filled text: as is, or written in the reader's language, such as a price. */
export type FilledValue = MessageValue | ((locale: Locale) => MessageValue);

/** What a filled text of a copy object is written as: its message and its values. */
export interface FilledSource {
  readonly text: string;
  readonly values: Readonly<Record<string, FilledValue>>;
}

/** The texts filled from a message, by language and by the text they give. */
const FILLED: Readonly<Record<SourceLocale, Map<string, FilledSource>>> = {
  en: new Map(),
  fr: new Map(),
};

function valuesIn(
  values: Readonly<Record<string, FilledValue>>,
  locale: Locale,
): Record<string, MessageValue> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      typeof value === "function" ? value(locale) : value,
    ]),
  );
}

function filledIn(locale: SourceLocale) {
  return (text: string, values: Readonly<Record<string, FilledValue>>): string => {
    const filled = format(text, valuesIn(values, locale), locale);
    FILLED[locale].set(filled, { text, values });
    return filled;
  };
}

/**
 * A text of a copy object filled with values the code knows, such as a price or a number of
 * templates: `filled.en("See all {count} templates", { count: TEMPLATE_COUNT })`. Another
 * language translates the message and fills it with the same values, so that a new price needs
 * no new translation. A value that depends on the language, such as an amount in euros, is a
 * function of it.
 */
export const filled = { en: filledIn("en"), fr: filledIn("fr") } as const;

/** The message a text of a copy object was filled from, if it was. */
export function filledSource(text: string, locale: SourceLocale = "en"): FilledSource | undefined {
  return FILLED[locale].get(text);
}

/** The message a copy function was made from, or undefined for a function that is not a text. */
export function messageSource(fn: unknown): MessageSource | undefined {
  return typeof fn === "function" ? SOURCES.get(fn) : undefined;
}

/** `editor.status.servers(count)` → the path, and the names of its values. */
function functionKey(key: string): { path: string; params: string[] } | null {
  const match = /^(.*)\(([^()]*)\)$/.exec(key);
  if (!match) {
    return null;
  }
  return { path: match[1]!, params: match[2] ? match[2].split(",") : [] };
}

const TRANSLATED = new WeakMap<object, Map<Locale, unknown>>();

/**
 * A copy object in a language. English and French are the code's; another language takes the
 * English object and replaces each text by its translation at the same path, `a.b.0.c`. A
 * function that returns a text is keyed with the names of its values, `a.count(count)`.
 */
export function translated<T>(source: SourceCopy<T>, domain: string, locale: Locale): T {
  return locale === "en" || locale === "fr" ? source[locale] : overlay(source.en, domain, locale);
}

/** The English object of a copy, with a language's translations in place of its texts. */
export function overlay<T>(english: T, domain: string, locale: TranslatedLocale): T {
  const done = TRANSLATED.get(english as object)?.get(locale);
  if (done !== undefined) {
    return done as T;
  }
  const catalog = LOADED.get(fileOf(locale, domain));
  if (!catalog) {
    return english;
  }
  const functions = new Map<string, { message: string; params: string[] }>();
  for (const [key, message] of Object.entries(catalog)) {
    const parsed = functionKey(key);
    if (parsed) {
      functions.set(parsed.path, { message, params: parsed.params });
    }
  }
  const replace = (value: unknown, path: string): unknown => {
    if (typeof value === "string") {
      const translation = catalog[path];
      const source = filledSource(value);
      return translation && source
        ? format(translation, valuesIn(source.values, locale), locale)
        : (translation ?? value);
    }
    if (typeof value === "function") {
      const translation = functions.get(path);
      if (!translation) {
        return value;
      }
      return (...args: unknown[]) =>
        format(
          translation.message,
          Object.fromEntries(
            translation.params.map((name, index) => [name, args[index] as string | number]),
          ),
          locale,
        );
    }
    if (Array.isArray(value)) {
      return value.map((item, index) => replace(item, child(path, String(index))));
    }
    if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, replace(item, child(path, key))]),
      );
    }
    return value;
  };
  const result = replace(english, "") as T;
  let byLocale = TRANSLATED.get(english as object);
  if (!byLocale) {
    byLocale = new Map();
    TRANSLATED.set(english as object, byLocale);
  }
  byLocale.set(locale, result);
  return result;
}

/** The key of a text inside a copy object. */
export function child(path: string, key: string): string {
  return path ? `${path}.${key}` : key;
}

/** A table of words the code keeps in English and French, such as the units of time. */
export interface WordTable {
  /** What the words are used for, for whoever translates them. */
  readonly note: string;
  /** Every key and its English. */
  readonly english: Readonly<Record<string, string>>;
  readonly french: Readonly<Record<string, string>>;
}

const WORD_TABLES = new Map<string, WordTable>();

/** The word tables made so far, by name, for the extraction of the texts to translate. */
export function wordTables(): ReadonlyMap<string, WordTable> {
  return WORD_TABLES;
}

/**
 * A table of words keyed by what the code holds, such as a statement's type. English and French
 * are written here; another language reads `words.json` at `name.key`. A key the table does not
 * have reads as `fallback` gives it.
 */
export function wordTable(
  name: string,
  note: string,
  french: Readonly<Record<string, string>>,
  fallback: (key: string) => string = (key) => key,
): (key: string, locale: Locale) => string {
  const english = Object.fromEntries(Object.keys(french).map((key) => [key, fallback(key)]));
  WORD_TABLES.set(name, { note, english, french });
  return (key, locale) => {
    if (locale === "en" || !Object.hasOwn(french, key)) {
      return fallback(key);
    }
    return locale === "fr"
      ? french[key]!
      : (catalogText(locale, "words", `${name}.${key}`) ?? fallback(key));
  };
}
