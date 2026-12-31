/**
 * `llms.txt` and `llms-full.txt` (https://llmstxt.org): what Disblock is, its
 * plans and its documentation, in Markdown, for AI assistants that cite it.
 * Built from the same data as the pages, so they never drift.
 */
import { templateCatalog, templateSlug } from "../blocks/templateCatalog.ts";
import { BLOCK_CATEGORY_SLUG_LIST } from "../data/blockCategories.ts";
import { BLOCK_REFERENCE, blockReferenceSeo, blocksOfCategory } from "../data/blockReference.ts";
import { BLOCK_REFERENCE_COPY } from "../data/blockReferenceCopy.ts";
import { requiresPaidPlan } from "../blocks/discordCapabilities.ts";
import { BLOG_COPY } from "../data/blogData.ts";
import { BLOG_SLUGS_BY_DATE } from "../data/blogMeta.ts";
import { blogPostsIn } from "../data/blogPostsAll.ts";
import { COMPARE_COPY, COMPARE_SOURCES } from "../data/compareData.ts";
import { docsIn } from "../data/docsCopy.ts";
import { type DocBlock, HELP_COPY, INLINE_BLOCK_PATTERN, stripInline } from "../data/docsData.ts";
import { DOC_SECTION_ARTICLES, DOC_SECTION_IDS, isDocSlug } from "../data/docsMeta.ts";
import { type FaqItem, LANDING_COPY } from "../data/landingData.ts";
import {
  type PublicPageKind,
  blockCategoryPageKind,
  blogPostPageKind,
  docPageKind,
  localeUrl,
  templatePageKind,
  toolPageKind,
} from "../data/publicRoutes.ts";
import { type Locale, SUPPORTED_LOCALES, englishName } from "../i18n/locales.ts";
import { PLAN_GRID, PLAN_NAMES } from "../data/planGrid.ts";
import { PRICING_COPY, pricingValue } from "../data/pricingData.ts";
import { SUPPORT_DISCORD_URL } from "../data/supportLinks.ts";
import { templateTextsIn } from "../data/templateTextAll.ts";
import { TEMPLATE_PAGES_COPY } from "../data/templatePagesData.ts";
import { toolsCopyIn } from "../data/toolsCopyAll.ts";
import { TOOL_SLUGS } from "../data/toolsMeta.ts";
import { resolveDocHref } from "../lib/docLinks.ts";
import { translated } from "../i18n/catalog.ts";
import { formatCount, formatEuros } from "../lib/plan.ts";
import { API_REFERENCE, agentSearchUrl } from "./agents.ts";

const LOCALE: Locale = "en";

function pageUrl(siteUrl: string, page: PublicPageKind): string {
  return localeUrl(siteUrl, LOCALE, page);
}

/** Article text with its inline syntax turned into plain Markdown and absolute links. */
function inline(siteUrl: string, articleUrl: string, text: string): string {
  return text
    .replace(INLINE_BLOCK_PATTERN, (_, _kind: string, label: string) => `\`${label}\``)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, target: string) => {
      const link = resolveDocHref(LOCALE, target);
      if (link.kind === "external") {
        return `[${label}](${link.href})`;
      }
      if (link.kind === "anchor") {
        return `[${label}](${articleUrl}${link.href})`;
      }
      const [base = "", anchor] = target.split("#");
      const page = isDocSlug(base) ? docPageKind(base) : (base as PublicPageKind);
      return `[${label}](${pageUrl(siteUrl, page)}${anchor ? `#${anchor}` : ""})`;
    });
}

function tableMarkdown(head: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n");
}

function blockMarkdown(siteUrl: string, articleUrl: string, block: DocBlock): string {
  const text = (value: string) => inline(siteUrl, articleUrl, value);
  switch (block.type) {
    case "p":
      return text(block.text);
    case "list":
      return block.items
        .map((item, index) => `${block.ordered ? `${index + 1}.` : "-"} ${text(item)}`)
        .join("\n");
    case "steps":
      return block.items
        .map((item, index) => `${index + 1}. **${item.title}** ${text(item.text)}`)
        .join("\n");
    case "callout":
      return `> **${block.title}** ${text(block.text)}`;
    case "table":
      return tableMarkdown(
        block.head.map(text),
        block.rows.map((row) => row.map(text)),
      );
    case "blocks":
      return `_${text(block.caption)}_`;
    case "keys":
      return block.items
        .map((item) => `- ${item.keys.join(" + ")}: ${text(item.label)}`)
        .join("\n");
    case "qa":
      return block.items
        .map((item) => `**${text(item.question)}**\n\n${item.answer.map(text).join("\n\n")}`)
        .join("\n\n");
  }
}

/** The plan grid as a Markdown table, from the pricing page's own rows. */
function plansTable(): string {
  const copy = translated(PRICING_COPY, "pricing", LOCALE).table;
  return tableMarkdown(
    ["", ...PLAN_GRID.plans.map(({ plan }) => PLAN_NAMES[plan])],
    copy.rows.map((row) => [
      row.label,
      ...PLAN_GRID.plans.map(({ limits }) => pricingValue(row.value, limits, copy.words, LOCALE)),
    ]),
  );
}

function intro(): string[] {
  const landing = translated(LANDING_COPY, "landing", LOCALE);
  return [
    `# Disblock`,
    ``,
    `> ${landing.seo.description}`,
    ``,
    `Disblock is a visual Discord bot builder: you assemble triggers, conditions and actions as blocks in the browser, test them in a simulator, and Disblock hosts the bot 24/7. Free bots answer slash commands, buttons, select menus and modals over Discord's HTTP interactions, so they never sleep; Nano, Starter, Pro, Ultra and Max are sold per bot and raise the limits; Starter and above add gateway events (members joining, messages, reactions…) and scheduled tasks (at an interval or at a local time). Prices are in euros, tax included.`,
    ``,
    landing.identity,
  ];
}

function questions(items: readonly FaqItem[], text: (value: string) => string): string[] {
  return items.flatMap((item) => [`**${item.question}**`, ``, text(item.answer), ``]);
}

/** How an assistant or a program reaches the bots of an account, and where it finds help. */
function access(siteUrl: string): string[] {
  return [
    `## For assistants and developers`,
    ``,
    `An assistant can read, fix, change and deploy the bots of an account once its owner has signed in and chosen what it may do. No access opens Discord tokens, secret values or billing.`,
    ``,
    `- [How to get access](${siteUrl}/auth.md): OAuth 2.1 or a personal token, and the permission each action needs.`,
    `- MCP server: \`${siteUrl}/mcp\`, over Streamable HTTP. [Its card](${siteUrl}/mcp/server-card) describes it.`,
    `- [API reference](${API_REFERENCE}): the same access as a JSON API, at \`${siteUrl}/api/v1\`.`,
    `- [Skills for assistants](${siteUrl}/.well-known/agent-skills/index.json): instructions to fix a bot, change it, or check its program in continuous integration.`,
    ...(SUPPORT_DISCORD_URL
      ? [`- [Official Discord server](${SUPPORT_DISCORD_URL}): help from the team and other users.`]
      : []),
  ];
}

/** One line per plan, from the plan grid. */
function planLine({ plan, limits }: (typeof PLAN_GRID.plans)[number]): string {
  const count = (value: number | null) =>
    value === null ? "unlimited" : formatCount(value, LOCALE);
  return `- ${PLAN_NAMES[plan]}: ${[
    `${formatEuros(limits.price_month_cents, LOCALE)} per bot per month`,
    ...(limits.price_year_cents
      ? [`or ${formatEuros(limits.price_year_cents, LOCALE)} per year`]
      : [`up to ${PLAN_GRID.free_bots_per_account} bots per account`]),
    `${count(limits.monthly_executions)} DCU per month (one per run, more for large generated images)`,
    `${count(limits.max_guilds)} servers`,
    `${count(limits.saved_variables)} saved variables`,
    limits.gateway ? "gateway events and scheduled tasks" : "interactions only",
  ].join(", ")}`;
}

export function llmsTxt(siteUrl: string): string {
  const docs = docsIn(LOCALE);
  const templates = translated(TEMPLATE_PAGES_COPY, "templatePages", LOCALE);
  const templateTexts = templateTextsIn(LOCALE);
  const tools = toolsCopyIn(LOCALE);
  const blog = translated(BLOG_COPY, "blogPage", LOCALE);
  const blogPosts = blogPostsIn(LOCALE);
  const compare = translated(COMPARE_COPY, "compare", LOCALE);
  const pricing = translated(PRICING_COPY, "pricing", LOCALE);

  return [
    ...intro(),
    ``,
    `Every page below is also Markdown: ask for it with the header \`Accept: text/markdown\`, or add \`index.md\` to its address. To search them all, open ${agentSearchUrl(siteUrl, LOCALE)}.`,
    ``,
    `Plans:`,
    ``,
    ...PLAN_GRID.plans.map(planLine),
    ``,
    ...access(siteUrl),
    ``,
    `## Docs`,
    ``,
    `- [${translated(HELP_COPY, "help", LOCALE).seo.title}](${pageUrl(siteUrl, "help")}): ${translated(HELP_COPY, "help", LOCALE).seo.description}`,
    ...DOC_SECTION_IDS.flatMap((section) =>
      DOC_SECTION_ARTICLES[section].map(
        (slug) =>
          `- [${docs[slug].title}](${pageUrl(siteUrl, docPageKind(slug))}): ${docs[slug].summary}`,
      ),
    ),
    ``,
    `## Block reference`,
    ``,
    `- [${blockReferenceSeo(LOCALE, null).title}](${pageUrl(siteUrl, "docs/blocks")}): ${blockReferenceSeo(LOCALE, null).description}`,
    ...BLOCK_CATEGORY_SLUG_LIST.map(
      (slug) =>
        `- [${translated(BLOCK_REFERENCE_COPY, "blockReference", LOCALE).categories[slug].name}](${pageUrl(siteUrl, blockCategoryPageKind(slug))}): ${translated(BLOCK_REFERENCE_COPY, "blockReference", LOCALE).categories[slug].intro}`,
    ),
    ``,
    `## Pricing`,
    ``,
    `- [${pricing.seo.title}](${pageUrl(siteUrl, "pricing")}): ${pricing.seo.description}`,
    `- [${compare.seo.title}](${pageUrl(siteUrl, "compare/botghost")}): ${compare.seo.description}`,
    ``,
    `## Templates`,
    ``,
    `- [${templates.seo.indexTitle}](${pageUrl(siteUrl, "templates")}): ${templates.seo.indexDescription}`,
    ...templateCatalog("en").map(
      (template) =>
        `- [${template.name}](${pageUrl(siteUrl, templatePageKind(templateSlug(template.id)))}): ${template.plan === "free" ? "Free" : "Starter+"}. ${stripInline(templateTexts[template.id].summary)}`,
    ),
    ``,
    `## Free tools`,
    ``,
    `- [${tools.index.seo.title}](${pageUrl(siteUrl, "tools")}): ${tools.index.seo.description}`,
    ...TOOL_SLUGS.map(
      (slug) =>
        `- [${tools.tools[slug].name}](${pageUrl(siteUrl, toolPageKind(slug))}): ${tools.tools[slug].summary}`,
    ),
    ``,
    `## Blog`,
    ``,
    `- [${blog.index.seo.title}](${pageUrl(siteUrl, "blog")}): ${blog.index.seo.description}`,
    ...BLOG_SLUGS_BY_DATE.map(
      (slug) =>
        `- [${blogPosts[slug].title}](${pageUrl(siteUrl, blogPostPageKind(slug))}): ${blogPosts[slug].summary}`,
    ),
    ``,
    `## Optional`,
    ``,
    `- [Full text](${siteUrl}/llms-full.txt): the documentation, plans, common questions, comparison, templates, tools, blog and every block, in one file.`,
    ...SUPPORTED_LOCALES.filter((locale) => locale !== LOCALE).map((locale) => {
      const link = (text: string, page?: PublicPageKind) =>
        `[${text}](${localeUrl(siteUrl, locale, page)})`;
      return `- ${link(`Disblock in ${englishName(locale)}`)}: the same pages, such as the ${link("documentation", "help")}, ${link("templates", "templates")} and ${link("plans", "pricing")}.`;
    }),
    `- [Terms of service](${pageUrl(siteUrl, "terms")})`,
    `- [Privacy policy](${pageUrl(siteUrl, "privacy")})`,
    ``,
  ].join("\n");
}

export function llmsFullTxt(siteUrl: string): string {
  const docs = docsIn(LOCALE);
  const pricing = translated(PRICING_COPY, "pricing", LOCALE);
  const tools = toolsCopyIn(LOCALE);
  const blogPosts = blogPostsIn(LOCALE);
  const compare = translated(COMPARE_COPY, "compare", LOCALE);
  const templatePages = translated(TEMPLATE_PAGES_COPY, "templatePages", LOCALE);
  const articles = DOC_SECTION_IDS.flatMap((section) => DOC_SECTION_ARTICLES[section]).map(
    (slug) => {
      const article = docs[slug];
      const url = pageUrl(siteUrl, docPageKind(slug));
      return [
        `## ${article.title}`,
        ``,
        `Source: ${url}`,
        ``,
        `> ${article.summary}`,
        ``,
        ...article.sections.flatMap((section) => [
          `### ${section.heading}`,
          ``,
          ...section.blocks.flatMap((block) => [blockMarkdown(siteUrl, url, block), ``]),
        ]),
      ].join("\n");
    },
  );

  return [
    ...intro(),
    ``,
    `## Plans`,
    ``,
    `Source: ${pageUrl(siteUrl, "pricing")}`,
    ``,
    plansTable(),
    ``,
    pricing.table.footnote,
    ``,
    `${pricing.credits.heading}: ${pricing.credits.text}`,
    ``,
    ...access(siteUrl),
    ``,
    `## Common questions`,
    ``,
    `Source: ${pageUrl(siteUrl, "landing")}`,
    ``,
    ...questions(translated(LANDING_COPY, "landing", LOCALE).faq.items, (answer) =>
      inline(siteUrl, pageUrl(siteUrl, "landing"), answer),
    ),
    `### ${pricing.faq.heading}`,
    ``,
    `Source: ${pageUrl(siteUrl, "pricing")}`,
    ``,
    ...questions(pricing.faq.items, (answer) =>
      inline(siteUrl, pageUrl(siteUrl, "pricing"), answer),
    ),
    `## ${compare.hero.title}`,
    ``,
    `Source: ${pageUrl(siteUrl, "compare/botghost")}`,
    ``,
    compare.checked,
    ``,
    tableMarkdown(
      ["", compare.table.disblock, compare.table.botghost],
      compare.rows.map((row) => [row.topic, row.disblock, row.botghost]),
    ),
    ``,
    ...[compare.strengths.disblock, compare.strengths.botghost].flatMap((side) => [
      `${side.title}:`,
      ``,
      ...side.items.map((item) => `- ${item}`),
      ``,
    ]),
    `${compare.sources.heading}: ${COMPARE_SOURCES.map(({ label, url }) => `[${label}](${url})`).join(", ")}. ${compare.sources.note}`,
    ``,
    ...articles,
    `## Templates`,
    ``,
    `Source: ${pageUrl(siteUrl, "templates")}`,
    ``,
    ...templateCatalog("en").flatMap((template) => {
      const text = templateTextsIn(LOCALE)[template.id];
      const url = pageUrl(siteUrl, templatePageKind(templateSlug(template.id)));
      const markdown = (value: string) => inline(siteUrl, url, value);
      return [
        `### ${text.name} (${template.plan === "free" ? "Free" : "Starter+"})`,
        ``,
        `Source: ${url}`,
        ``,
        markdown(text.summary),
        ``,
        ...text.highlights.map((highlight) => `- ${markdown(highlight)}`),
        ``,
        `${templatePages.page.howItWorks}:`,
        ``,
        ...text.how.map((step, index) => `${index + 1}. ${markdown(step)}`),
        ``,
        `${templatePages.page.setup}:`,
        ``,
        ...template.fields.map(({ key }) => {
          const field = text.fields[key];
          if (!field) {
            throw new Error(`The template ${template.id} has no text for its field ${key}`);
          }
          return `- ${field.label}: ${markdown(field.hint)}`;
        }),
        ``,
        `${templatePages.page.ideas}:`,
        ``,
        ...text.ideas.map((idea) => `- ${markdown(idea)}`),
        ``,
        ...questions(text.faq, markdown),
      ];
    }),
    `## Free tools`,
    ``,
    `Source: ${pageUrl(siteUrl, "tools")}`,
    ``,
    ...TOOL_SLUGS.flatMap((slug) => {
      const tool = tools.tools[slug];
      const url = pageUrl(siteUrl, toolPageKind(slug));
      return [
        `### ${tool.name}`,
        ``,
        `Source: ${url}`,
        ``,
        `> ${tool.summary}`,
        ``,
        ...tool.sections.flatMap((section) => [
          `#### ${section.heading}`,
          ``,
          ...section.blocks.flatMap((block) => [blockMarkdown(siteUrl, url, block), ``]),
        ]),
      ];
    }),
    `## Blog`,
    ``,
    `Source: ${pageUrl(siteUrl, "blog")}`,
    ``,
    ...BLOG_SLUGS_BY_DATE.flatMap((slug) => {
      const post = blogPosts[slug];
      const url = pageUrl(siteUrl, blogPostPageKind(slug));
      return [
        `### ${post.title}`,
        ``,
        `Source: ${url}`,
        ``,
        `> ${post.summary}`,
        ``,
        ...post.sections.flatMap((section) => [
          `#### ${section.heading}`,
          ``,
          ...section.blocks.flatMap((block) => [blockMarkdown(siteUrl, url, block), ``]),
        ]),
      ];
    }),
    `## Block reference`,
    ``,
    `Every block of the editor (${BLOCK_REFERENCE.length}), by palette category. "Starter+" blocks need Starter, Pro, Ultra or Max; the others work on every plan.`,
    ``,
    ...BLOCK_CATEGORY_SLUG_LIST.flatMap((slug) => [
      `### ${translated(BLOCK_REFERENCE_COPY, "blockReference", LOCALE).categories[slug].name}`,
      ``,
      `Source: ${pageUrl(siteUrl, blockCategoryPageKind(slug))}`,
      ``,
      ...blocksOfCategory(slug).map(
        (block) =>
          `- \`${block.type}\` (${block.label.en})${requiresPaidPlan(block.type) ? ", Starter+" : ""}: ${block.description}`,
      ),
      ``,
    ]),
  ].join("\n");
}
