import type { Plan } from "../api.ts";
import type { BotPresence, ComponentRow, Embed, EmbedFooter } from "../types.ts";
import { DISCORD_LIMITS } from "../discord/discordLimits.ts";
import { layoutSize } from "../discord/layout.ts";

/**
 * The watermark of Free bots, in the footer of embeds and at the end of layouts, as the runtime adds it
 * (`crates/program/src/watermark.rs`): both follow
 * `crates/program/fixtures/watermark.json`, so the preview shows what is sent.
 */
export const WATERMARK_TEXT = "Made with Disblock";

/** The mark of a layout, which has no footer: a last line in Discord's small text. */
export const LAYOUT_WATERMARK = `-# ${WATERMARK_TEXT}`;

/** The watermark a bot's plan adds to its messages, with the icon shown next to it in embeds. */
export interface Watermark {
  iconUrl: string | null;
}

function charCount(text: string | undefined): number {
  return text ? Array.from(text).length : 0;
}

/** The characters Discord counts towards a message's 6,000-character budget. */
function embedChars(embed: Embed): number {
  return (
    charCount(embed.title) +
    charCount(embed.description) +
    charCount(embed.author?.name) +
    charCount(embed.footer?.text) +
    embed.fields.reduce((sum, field) => sum + charCount(field.name) + charCount(field.value), 0)
  );
}

/**
 * Add "Made with Disblock", with `iconUrl`, as the footer of the last embed. A
 * footer with a text of its own replaces the mark; one whose text is blank gets
 * the mark and keeps its own icon. When the mark does not fit in the message's
 * characters, the embeds are returned unchanged.
 */
export function applyWatermark(embeds: Embed[], iconUrl: string | null): Embed[] {
  const last = embeds.at(-1);
  if (!last || last.footer?.text.trim()) {
    return embeds;
  }
  const used =
    embeds.reduce((sum, embed) => sum + embedChars(embed), 0) - charCount(last.footer?.text);
  if (used + charCount(WATERMARK_TEXT) > DISCORD_LIMITS.MAX_EMBED_TOTAL_LEN) {
    return embeds;
  }
  const icon = last.footer?.icon_url ?? iconUrl;
  const footer: EmbedFooter = {
    text: WATERMARK_TEXT,
    ...(icon ? { icon_url: icon } : {}),
  };
  return [...embeds.slice(0, -1), { ...last, footer }];
}

/**
 * Add the mark as the last component of a layout. When Discord's limits leave no room for it, the
 * components are returned unchanged.
 */
export function applyLayoutWatermark(message: {
  content: string;
  components: ComponentRow[];
  files: number;
}): ComponentRow[] {
  const size = layoutSize(message);
  return size.components < DISCORD_LIMITS.MAX_LAYOUT_COMPONENTS &&
    size.characters + charCount(LAYOUT_WATERMARK) <= DISCORD_LIMITS.MAX_LAYOUT_TEXT_LEN
    ? [...message.components, { type: "text", content: LAYOUT_WATERMARK }]
    : message.components;
}

/** Whether a message carries the mark {@link applyWatermark} or {@link applyLayoutWatermark} adds. */
export function isWatermarked(message: {
  embeds?: readonly Embed[];
  components?: readonly ComponentRow[];
}): boolean {
  const last = message.components?.at(-1);
  return (
    message.embeds?.at(-1)?.footer?.text === WATERMARK_TEXT ||
    (last?.type === "text" && last.content === LAYOUT_WATERMARK)
  );
}

/** The Disblock icon, served by the web app; the runtime links it on the public URL. */
export const WATERMARK_ICON_PATH = "/disblock-icon.png";

/**
 * The status of the bots whose plan does not let their owner choose one, as the
 * runtime sets it (`crates/runtime/src/attribution.rs`).
 */
export const LOCKED_PRESENCE: BotPresence = {
  status: "online",
  activity_type: "custom",
  activity_text: "Made by Disblock · disblock.org",
};

/** The watermark of a bot on `plan`: Free adds it, paid plans remove it. */
export function planWatermark(plan: Plan | null | undefined): Watermark | null {
  return plan === "free" ? { iconUrl: WATERMARK_ICON_PATH } : null;
}
