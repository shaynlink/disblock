/**
 * The social card of each public page, 1200×630, drawn at build time by
 * Takumi's Rust renderer from a small HTML layout in the Night theme.
 */
import { Renderer } from "@takumi-rs/core";
import { blockReferenceSeo } from "../data/blockReference.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { BLOG_COPY } from "../data/blogData.ts";
import { BLOG_META } from "../data/blogMeta.ts";
import { blogPostsIn } from "../data/blogPostsAll.ts";
import { COMPARE_COPY } from "../data/compareData.ts";
import { docsIn } from "../data/docsCopy.ts";
import { HELP_COPY } from "../data/docsData.ts";
import { LEGAL_COPY } from "../data/legalCopy.ts";
import {
  type PublicPageKind,
  blockCategoryOf,
  blogSlugOf,
  blogTagOf,
  docSlugOf,
  isBlockReferencePageKind,
  isLegalPageKind,
  templateSlugOf,
  toolSlugOf,
} from "../data/publicRoutes.ts";
import { LOCALE_META, type Locale } from "../i18n/locales.ts";
import { PRICING_COPY } from "../data/pricingData.ts";
import { templateTextsIn } from "../data/templateTextAll.ts";
import { TEMPLATE_PAGES_COPY } from "../data/templatePagesData.ts";
import { toolsCopyIn } from "../data/toolsCopyAll.ts";
import { escapeHtml } from "./build.ts";
import { templateOfPage } from "./pages.ts";
import { translated } from "../i18n/catalog.ts";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** A font of the cards: the family its file is registered under, and the file's package path. */
interface OgFont {
  family: string;
  file: string;
}

function variableFont(family: string, name: string, subsets: readonly string[]): OgFont[] {
  return subsets.map((subset) => ({
    family,
    file: `@fontsource-variable/${name}/files/${name}-${subset}-wght-normal.woff2`,
  }));
}

function notoSans(family: string, name: string, subset: string): OgFont[] {
  return ["400", "700"].map((weight) => ({
    family,
    file: `@fontsource/noto-sans-${name}/files/noto-sans-${name}-${subset}-${weight}-normal.woff2`,
  }));
}

const OG_FONTS: readonly OgFont[] = [
  ...variableFont("Bricolage Grotesque", "bricolage-grotesque", [
    "latin",
    "latin-ext",
    "vietnamese",
  ]),
  ...variableFont("Inter", "inter", [
    "latin",
    "latin-ext",
    "cyrillic",
    "cyrillic-ext",
    "greek",
    "greek-ext",
    "vietnamese",
  ]),
  ...notoSans("Noto Sans Devanagari", "devanagari", "devanagari"),
  ...notoSans("Noto Sans Thai", "thai", "thai"),
  ...notoSans("Noto Sans SC", "sc", "chinese-simplified"),
  ...notoSans("Noto Sans JP", "jp", "japanese"),
  ...notoSans("Noto Sans TC", "tc", "chinese-traditional"),
  ...notoSans("Noto Sans KR", "kr", "korean"),
];

/** The fonts' files, as package paths: the build reads them and passes their bytes. */
export const OG_FONT_FILES: readonly string[] = OG_FONTS.map((font) => font.file);

/** The languages Bricolage Grotesque and Inter cannot write, with the font that does. */
const SCRIPT_FONTS: Partial<Record<Locale, string>> = {
  hi: "Noto Sans Devanagari",
  th: "Noto Sans Thai",
  "zh-CN": "Noto Sans SC",
  ja: "Noto Sans JP",
  "zh-TW": "Noto Sans TC",
  ko: "Noto Sans KR",
};

/** The Disblock mark, as `LogoMark` draws it. */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#151713"/><path transform="translate(0 -0.5)" fill="#c6f135" d="M8 10a2 2 0 0 1 2-2h2l2 3h4l2-3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2l-2 3h-4l-2-3h-2a2 2 0 0 1-2-2z"/></svg>`;
const LOGO_URL = `data:image/svg+xml;base64,${btoa(LOGO_SVG)}`;

/** What a page's card says: a kicker above the title, and an optional line below it. */
export interface OgCard {
  kicker: string;
  title: string;
  subtitle?: string;
}

function stripInline(text: string): string {
  return text.replaceAll("`", "").replaceAll("**", "");
}

/** The characters as wide as two letters: ideographs, kana, hangul and their punctuation. */
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]/g;

/** How wide a text is, in letters. */
function widthOf(text: string): number {
  return text.length + (text.match(WIDE)?.length ?? 0);
}

/** A text at most `max` letters wide, cut between two words of its language with an ellipsis. */
export function clamp(text: string, max: number, locale: Locale): string {
  if (widthOf(text) <= max) {
    return text;
  }
  const words = new Intl.Segmenter(LOCALE_META[locale].intl, { granularity: "word" });
  let cut = "";
  for (const { segment } of words.segment(text)) {
    if (widthOf(cut + segment) > max - 1) {
      break;
    }
    cut += segment;
  }
  return `${cut.trimEnd()}…`;
}

export function ogCard(locale: Locale, page: PublicPageKind): OgCard {
  if (isLegalPageKind(page)) {
    return { kicker: "Disblock", title: translated(LEGAL_COPY, "legal", locale)[page].title };
  }
  if (page === "help") {
    const help = translated(HELP_COPY, "help", locale);
    return { kicker: help.nav.helpCenter, title: help.hero.title, subtitle: help.hero.subtitle };
  }
  if (page === "pricing") {
    const pricing = translated(PRICING_COPY, "pricing", locale);
    return { kicker: pricing.hero.eyebrow, title: pricing.hero.title };
  }
  if (page === "compare/botghost") {
    const compare = translated(COMPARE_COPY, "compare", locale);
    return {
      kicker: compare.hero.eyebrow,
      title: compare.hero.title,
      subtitle: compare.hero.subtitle,
    };
  }
  const tools = toolsCopyIn(locale);
  if (page === "tools") {
    return {
      kicker: tools.index.hero.eyebrow,
      title: tools.index.hero.title,
      subtitle: tools.index.hero.subtitle,
    };
  }
  const tool = toolSlugOf(page);
  if (tool) {
    const text = tools.tools[tool];
    return { kicker: text.hero.eyebrow, title: text.hero.title, subtitle: text.hero.subtitle };
  }
  const blogCopy = translated(BLOG_COPY, "blogPage", locale);
  if (page === "blog") {
    return {
      kicker: blogCopy.index.hero.eyebrow,
      title: blogCopy.index.hero.title,
      subtitle: blogCopy.index.hero.subtitle,
    };
  }
  const blogTag = blogTagOf(page);
  if (blogTag) {
    const tagName = blogCopy.tags[blogTag];
    return {
      kicker: blogCopy.tagPage.eyebrow,
      title: blogCopy.tagPage.title(tagName),
      subtitle: blogCopy.tagPage.seoDescription(tagName),
    };
  }
  const blogSlug = blogSlugOf(page);
  if (blogSlug) {
    const post = blogPostsIn(locale)[blogSlug];
    const tags = BLOG_META[blogSlug].tags.map((tag) => blogCopy.tags[tag]).join(" · ");
    return {
      kicker: `${blogCopy.breadcrumb} · ${tags}`,
      title: post.title,
      subtitle: stripInline(post.summary),
    };
  }
  const templates = translated(TEMPLATE_PAGES_COPY, "templatePages", locale);
  if (page === "templates") {
    return { kicker: templates.hero.eyebrow, title: templates.hero.title };
  }
  if (templateSlugOf(page)) {
    const template = templateOfPage(page, locale);
    const text = templateTextsIn(locale)[template.id];
    return {
      kicker: `${templates.page.eyebrow(template.category)} · ${template.plan === "free" ? templates.free : templates.pro}`,
      title: text.name,
      subtitle: stripInline(text.summary),
    };
  }
  if (isBlockReferencePageKind(page)) {
    const blocks = translated(BLOCK_REFERENCE_COPY, "blockReference", locale);
    const category = blockCategoryOf(page);
    return {
      kicker: blocks.title,
      title: category ? blocks.categories[category].name : blocks.hero.title,
      subtitle: category
        ? blocks.categories[category].intro
        : blockReferenceSeo(locale, null).description,
    };
  }
  const slug = docSlugOf(page);
  if (!slug) {
    throw new Error(`No social card for "${page}"`);
  }
  const article = docsIn(locale)[slug];
  return {
    kicker: translated(HELP_COPY, "help", locale).nav.docs,
    title: article.title,
    subtitle: stripInline(article.summary),
  };
}

/** The card as the HTML Takumi lays out. */
export function ogCardHtml(card: OgCard, locale: Locale): string {
  const { intl } = LOCALE_META[locale];
  const script = SCRIPT_FONTS[locale];
  const text = `Inter${script ? `,'${script}'` : ""}`;
  const display = `'Bricolage Grotesque',${text}`;
  const subtitle = card.subtitle
    ? `<span style="color:#a5aa9c;font-size:32px;line-height:1.35">${escapeHtml(clamp(card.subtitle, 150, locale))}</span>`
    : "";
  const titleSize = widthOf(card.title) <= 48 ? 80 : script ? 56 : 64;
  // Vowel signs and tone marks stand above and below the letters of these languages.
  const titleLine = script
    ? "line-height:1.3"
    : `line-height:${locale === "vi" ? "1.25" : "1.05"};letter-spacing:-1.5px`;
  return [
    `<div style="display:flex;flex-direction:column;justify-content:space-between;width:100%;height:100%;padding:72px;background:#0f100e;color:#eef0e8;font-family:${text};border-bottom:12px solid #c6f135">`,
    `<div style="display:flex;align-items:center;gap:20px"><img src="${LOGO_URL}" width="64" height="64"/><span style="font-family:${display};font-size:40px;font-weight:700">Disblock</span></div>`,
    `<div style="display:flex;flex-direction:column;gap:24px">`,
    `<span style="color:#c6f135;font-size:28px;font-weight:600${script ? "" : ";letter-spacing:2px"}">${escapeHtml(card.kicker.toLocaleUpperCase(intl))}</span>`,
    `<span style="font-family:${display};font-size:${titleSize}px;font-weight:700;${titleLine}">${escapeHtml(clamp(card.title, 90, locale))}</span>`,
    subtitle,
    `</div>`,
    `<span style="color:#7f8577;font-size:26px">disblock.org</span>`,
    `</div>`,
  ].join("");
}

/** A renderer with the bytes of each of `OG_FONT_FILES` loaded once, turning a page into its PNG card. */
export async function createOgRenderer(
  fonts: Uint8Array[],
): Promise<(locale: Locale, page: PublicPageKind) => Promise<Uint8Array>> {
  const renderer = new Renderer();
  await Promise.all(
    fonts.map((data, index) => renderer.registerFont({ name: OG_FONTS[index]!.family, data })),
  );
  return (locale, page) =>
    renderer.render(ogCardHtml(ogCard(locale, page), locale), {
      width: OG_WIDTH,
      height: OG_HEIGHT,
    });
}
