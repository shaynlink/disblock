/**
 * The social card of each public page, 1200×630, drawn at build time by
 * Takumi's Rust renderer from a small HTML layout in the Night theme.
 */
import { Renderer } from "@takumi-rs/core";
import { blockReferenceSeo } from "../data/blockReference.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { BLOG_COPY } from "../data/blogData.ts";
import { BLOG_META } from "../data/blogMeta.ts";
import { BLOG_POSTS } from "../data/blogPostsAll.ts";
import { COMPARE_COPY } from "../data/compareData.ts";
import { DOCS_COPY } from "../data/docsCopy.ts";
import { HELP_COPY } from "../data/docsData.ts";
import { LEGAL_COPY } from "../data/legalCopy.ts";
import {
  type Locale,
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
import { PRICING_COPY } from "../data/pricingData.ts";
import { TEMPLATE_TEXT } from "../data/templateTextAll.ts";
import { TEMPLATE_PAGES_COPY } from "../data/templatePagesData.ts";
import { TOOLS_COPY } from "../data/toolsCopyAll.ts";
import { escapeHtml } from "./build.ts";
import { templateOfPage } from "./pages.ts";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** The fonts of the cards, as package paths: the build reads them and passes their bytes. */
export const OG_FONT_FILES = [
  "@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2",
  "@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-ext-wght-normal.woff2",
  "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2",
];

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

/** At most `max` characters, cut at a word with an ellipsis. */
function clamp(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export function ogCard(locale: Locale, page: PublicPageKind): OgCard {
  if (isLegalPageKind(page)) {
    return { kicker: "Disblock", title: LEGAL_COPY[locale][page].title };
  }
  if (page === "help") {
    const help = HELP_COPY[locale];
    return { kicker: help.nav.helpCenter, title: help.hero.title, subtitle: help.hero.subtitle };
  }
  if (page === "pricing") {
    const pricing = PRICING_COPY[locale];
    return { kicker: pricing.hero.eyebrow, title: pricing.hero.title };
  }
  if (page === "compare/botghost") {
    const compare = COMPARE_COPY[locale];
    return {
      kicker: compare.hero.eyebrow,
      title: compare.hero.title,
      subtitle: compare.hero.subtitle,
    };
  }
  const tools = TOOLS_COPY[locale];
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
  const blogCopy = BLOG_COPY[locale];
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
    const post = BLOG_POSTS[locale][blogSlug];
    const tags = BLOG_META[blogSlug].tags.map((tag) => blogCopy.tags[tag]).join(" · ");
    return {
      kicker: `${blogCopy.breadcrumb} · ${tags}`,
      title: post.title,
      subtitle: stripInline(post.summary),
    };
  }
  const templates = TEMPLATE_PAGES_COPY[locale];
  if (page === "templates") {
    return { kicker: templates.hero.eyebrow, title: templates.hero.title };
  }
  if (templateSlugOf(page)) {
    const template = templateOfPage(page);
    const text = TEMPLATE_TEXT[locale][template.id];
    return {
      kicker: `${templates.page.eyebrow(templates.categories[template.category])} · ${template.plan === "free" ? templates.free : templates.pro}`,
      title: text.name,
      subtitle: stripInline(text.summary),
    };
  }
  if (isBlockReferencePageKind(page)) {
    const blocks = BLOCK_REFERENCE_COPY[locale];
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
  const article = DOCS_COPY[locale][slug];
  return {
    kicker: HELP_COPY[locale].nav.docs,
    title: article.title,
    subtitle: stripInline(article.summary),
  };
}

/** The card as the HTML Takumi lays out. */
export function ogCardHtml(card: OgCard): string {
  const subtitle = card.subtitle
    ? `<span style="color:#a5aa9c;font-size:32px;line-height:1.35">${escapeHtml(clamp(card.subtitle, 150))}</span>`
    : "";
  const titleSize = card.title.length > 48 ? 64 : 80;
  return [
    `<div style="display:flex;flex-direction:column;justify-content:space-between;width:100%;height:100%;padding:72px;background:#0f100e;color:#eef0e8;font-family:Inter;border-bottom:12px solid #c6f135">`,
    `<div style="display:flex;align-items:center;gap:20px"><img src="${LOGO_URL}" width="64" height="64"/><span style="font-family:'Bricolage Grotesque';font-size:40px;font-weight:700">Disblock</span></div>`,
    `<div style="display:flex;flex-direction:column;gap:24px">`,
    `<span style="color:#c6f135;font-size:28px;font-weight:600;text-transform:uppercase;letter-spacing:2px">${escapeHtml(card.kicker)}</span>`,
    `<span style="font-family:'Bricolage Grotesque';font-size:${titleSize}px;font-weight:700;line-height:1.05;letter-spacing:-1.5px">${escapeHtml(clamp(card.title, 90))}</span>`,
    subtitle,
    `</div>`,
    `<span style="color:#7f8577;font-size:26px">disblock.org</span>`,
    `</div>`,
  ].join("");
}

/** A renderer with the fonts of `OG_FONT_FILES` loaded once, turning a page into its PNG card. */
export async function createOgRenderer(
  fonts: Uint8Array[],
): Promise<(locale: Locale, page: PublicPageKind) => Promise<Uint8Array>> {
  const renderer = new Renderer();
  await Promise.all(fonts.map((font) => renderer.registerFont(font)));
  return (locale, page) =>
    renderer.render(ogCardHtml(ogCard(locale, page)), { width: OG_WIDTH, height: OG_HEIGHT });
}
