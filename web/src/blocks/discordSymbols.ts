/** Discord's own notation for what it names, as people copy and paste it. */
import { EMOJI_BY_NAME } from "./emojis.ts";

/** What a one-line field names. A pasted mention, link or `:name:` is read as just that. */
export type DiscordSymbol =
  | "channel"
  | "role"
  | "member"
  | "message"
  | "event"
  | "invite"
  | "customEmoji"
  | "emoji";

const ID = String.raw`\d{17,20}`;
const SITE = String.raw`^(?:https?:\/\/)?(?:(?:canary|ptb)\.)?discord(?:app)?\.com`;

const PASTED: Readonly<Record<Exclude<DiscordSymbol, "emoji">, readonly RegExp[]>> = {
  channel: [
    new RegExp(`^<#(${ID})>$`),
    new RegExp(`${SITE}/channels/(?:${ID}|@me)/(${ID})(?:/${ID})?/?$`),
  ],
  role: [new RegExp(`^<@&(${ID})>$`)],
  member: [new RegExp(`^<@!?(${ID})>$`), new RegExp(`${SITE}/users/(${ID})/?$`)],
  message: [new RegExp(`${SITE}/channels/(?:${ID}|@me)/${ID}/(${ID})/?$`)],
  event: [new RegExp(`${SITE}/events/${ID}/(${ID})/?$`)],
  invite: [/^(?:https?:\/\/)?discord\.gg\/([\w-]+)\/?$/, new RegExp(`${SITE}/invite/([\\w-]+)/?$`)],
  customEmoji: [new RegExp(`^<a?:\\w+:(${ID})>$`)],
};

/**
 * The value a field keeps for what was typed: the ID of a pasted mention or link, the emoji of
 * a `:name:`. Anything else, variables included, stays as typed.
 */
export function readSymbol(symbol: DiscordSymbol, typed: string): string {
  const text = typed.trim();
  if (symbol === "emoji") {
    const name = /^:([\w+-]+):$/.exec(text)?.[1].toLowerCase();
    return (name && EMOJI_BY_NAME.get(name)) ?? typed;
  }
  for (const pattern of PASTED[symbol]) {
    const id = pattern.exec(text)?.[1];
    if (id) {
      return id;
    }
  }
  return typed;
}

const FIELD_SYMBOLS: ReadonlyArray<readonly [RegExp, DiscordSymbol]> = [
  [/^EMOJI$/, "emoji"],
  [/^EMOJI_ID$/, "customEmoji"],
  [/^(THREAD|CATEGORY|([A-Z]+_)?CHANNEL)_ID$/, "channel"],
  [/^ROLE_ID$/, "role"],
  [/^(USER|MEMBER)_ID$/, "member"],
  [/^(MESSAGE_ID|REPLY_TO)$/, "message"],
  [/^EVENT_ID$/, "event"],
  [/^CODE$/, "invite"],
];

/** What the field of that name holds, or null for a plain text. */
export function symbolOf(field: string): DiscordSymbol | null {
  return FIELD_SYMBOLS.find(([pattern]) => pattern.test(field))?.[1] ?? null;
}
