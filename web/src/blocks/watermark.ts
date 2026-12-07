import type { Plan } from "../api.ts";
import type { Embed, EmbedFooter } from "../types.ts";
import { DISCORD_LIMITS } from "../discord/discordLimits.ts";

/**
 * The embed footer watermark of Free bots, as the runtime adds it
 * (`crates/program/src/watermark.rs`): both follow
 * `crates/program/fixtures/watermark.json`, so the preview shows what is sent.
 */
export const WATERMARK_TEXT = "Made with Disblock";

const SEPARATOR = " · ";

/** The watermark a bot's plan adds to its embeds, with the icon shown next to it. */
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
 * Add "Made with Disblock" to the footer of the last embed: as the footer,
 * with `iconUrl`, when it has none; after its text otherwise, keeping its own
 * icon. The footer's own text is cut to stay within Discord's limits; when
 * even the bare mark does not fit, the embeds are returned unchanged.
 */
export function applyWatermark(embeds: Embed[], iconUrl: string | null): Embed[] {
  const last = embeds.at(-1);
  if (!last) {
    return embeds;
  }
  const others = embeds.slice(0, -1);
  const used =
    others.reduce((sum, embed) => sum + embedChars(embed), 0) +
    embedChars(last) -
    charCount(last.footer?.text);
  const budget = Math.min(
    Math.max(DISCORD_LIMITS.MAX_EMBED_TOTAL_LEN - used, 0),
    DISCORD_LIMITS.MAX_EMBED_FOOTER_TEXT_LEN,
  );
  const mark = charCount(WATERMARK_TEXT);
  if (budget < mark) {
    return embeds;
  }
  const icon = last.footer?.icon_url ?? iconUrl;
  let text = WATERMARK_TEXT;
  if (last.footer) {
    const room = Math.max(budget - mark - charCount(SEPARATOR), 0);
    const own = Array.from(last.footer.text.trimEnd()).slice(0, room).join("").trimEnd();
    if (own) {
      text = `${own}${SEPARATOR}${WATERMARK_TEXT}`;
    }
  }
  const footer: EmbedFooter = icon ? { text, icon_url: icon } : { text };
  return [...others, { ...last, footer }];
}

/** The Disblock icon, served by the web app; the runtime links it on the public URL. */
export const WATERMARK_ICON_PATH = "/disblock-icon.png";

/** The watermark of a bot on `plan`: Free adds it, paid plans remove it. */
export function planWatermark(plan: Plan | null | undefined): Watermark | null {
  return plan === "free" ? { iconUrl: WATERMARK_ICON_PATH } : null;
}
