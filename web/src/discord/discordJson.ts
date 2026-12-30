import type {
  ButtonSpec,
  ButtonStyle,
  ChannelFilter,
  ActionRowSpec,
  Embed,
  EntitySelectKind,
  SelectOption,
} from "../types.ts";

/*
 * Disblock's messages as Discord's API writes them, and back: what a bot, a webhook or
 * another embed tool sends and reads. Disblock keeps colours as `#RRGGBB` and an embed's
 * timestamp as "the time it is sent"; Discord wants an integer colour and an ISO date.
 */

export interface DiscordEmbedJson {
  title?: string;
  url?: string;
  description?: string;
  color?: number;
  timestamp?: string;
  author?: { name: string; url?: string; icon_url?: string };
  footer?: { text: string; icon_url?: string };
  thumbnail?: { url: string };
  image?: { url: string };
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}

export interface DiscordEmojiJson {
  id?: string;
  name: string;
  animated?: boolean;
}

export type DiscordComponentJson =
  | {
      type: 2;
      style: 1 | 2 | 3 | 4 | 5;
      label?: string;
      emoji?: DiscordEmojiJson;
      custom_id?: string;
      url?: string;
      disabled?: boolean;
    }
  | {
      type: 3;
      custom_id: string;
      options: Array<{
        label: string;
        value: string;
        description?: string;
        emoji?: DiscordEmojiJson;
        default?: boolean;
      }>;
      placeholder?: string;
      min_values?: number;
      max_values?: number;
      disabled?: boolean;
    }
  | {
      type: 5 | 6 | 7 | 8;
      custom_id: string;
      placeholder?: string;
      min_values?: number;
      max_values?: number;
      disabled?: boolean;
      channel_types?: number[];
    };

export interface DiscordActionRowJson {
  type: 1;
  components: DiscordComponentJson[];
}

export interface DiscordMessageJson {
  content?: string;
  embeds?: DiscordEmbedJson[];
  components?: DiscordActionRowJson[];
}

/** Why a pasted JSON could not be read, as a key the page translates. */
export type DiscordJsonError = "invalid_json" | "not_a_message";

export class DiscordJsonReadError extends Error {
  readonly reason: DiscordJsonError;

  constructor(reason: DiscordJsonError) {
    super(reason);
    this.reason = reason;
    this.name = "DiscordJsonReadError";
  }
}

const BUTTON_STYLE_CODES: Record<ButtonStyle, 1 | 2 | 3 | 4> = {
  primary: 1,
  secondary: 2,
  success: 3,
  danger: 4,
};

const ENTITY_SELECT_CODES: Record<EntitySelectKind, 5 | 6 | 7 | 8> = {
  user: 5,
  role: 6,
  mentionable: 7,
  channel: 8,
};

const CHANNEL_TYPE_CODES: Record<ChannelFilter, number> = {
  text: 0,
  voice: 2,
  category: 4,
  announcement: 5,
  stage: 13,
  forum: 15,
  media: 16,
};

/** `#5865F2` → 5793266. Null for anything that is not a six-digit hex colour. */
export function hexToColorInt(hex: string): number | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  return match ? Number.parseInt(match[1]!, 16) : null;
}

/** 5793266 → `#5865F2`. Null outside Discord's 24-bit range. */
export function colorIntToHex(value: number): string | null {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
    return null;
  }
  return `#${value.toString(16).padStart(6, "0").toUpperCase()}`;
}

const CUSTOM_EMOJI = /^<(a?):([\w~]{2,32}):(\d{17,20})>$/;

export function emojiToJson(emoji: string): DiscordEmojiJson {
  const match = CUSTOM_EMOJI.exec(emoji.trim());
  if (match) {
    return { id: match[3]!, name: match[2]!, ...(match[1] ? { animated: true } : {}) };
  }
  return { name: emoji.trim() };
}

export function emojiFromJson(emoji: DiscordEmojiJson): string {
  return emoji.id ? `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>` : emoji.name;
}

function present(value: string | undefined): string | undefined {
  return value?.trim() ? value : undefined;
}

/** One Disblock embed as Discord's API writes it; `sentAt` fills a timestamp. */
export function embedToJson(embed: Embed, sentAt: Date): DiscordEmbedJson {
  const color = embed.color ? hexToColorInt(embed.color) : null;
  const json: DiscordEmbedJson = {};
  if (present(embed.title)) json.title = embed.title;
  if (present(embed.url)) json.url = embed.url;
  if (present(embed.description)) json.description = embed.description;
  if (color !== null) json.color = color;
  if (embed.timestamp) json.timestamp = sentAt.toISOString();
  if (embed.author && present(embed.author.name)) {
    json.author = {
      name: embed.author.name,
      ...(present(embed.author.url) ? { url: embed.author.url } : {}),
      ...(present(embed.author.icon_url) ? { icon_url: embed.author.icon_url } : {}),
    };
  }
  if (embed.footer && present(embed.footer.text)) {
    json.footer = {
      text: embed.footer.text,
      ...(present(embed.footer.icon_url) ? { icon_url: embed.footer.icon_url } : {}),
    };
  }
  if (present(embed.thumbnail_url)) json.thumbnail = { url: embed.thumbnail_url! };
  if (present(embed.image_url)) json.image = { url: embed.image_url! };
  if (embed.fields.length > 0) {
    json.fields = embed.fields.map((field) => ({
      name: field.name,
      value: field.value,
      inline: field.inline,
    }));
  }
  return json;
}

function buttonToJson(button: ButtonSpec): DiscordComponentJson {
  const common = {
    ...(button.label ? { label: button.label } : {}),
    ...(button.emoji ? { emoji: emojiToJson(button.emoji) } : {}),
    ...(button.disabled ? { disabled: true } : {}),
  };
  return button.type === "link"
    ? { type: 2, style: 5, url: button.url, ...common }
    : { type: 2, style: BUTTON_STYLE_CODES[button.style], custom_id: button.id, ...common };
}

function selectBounds(row: { min_values?: number; max_values?: number; disabled: boolean }) {
  return {
    ...(row.min_values !== undefined ? { min_values: row.min_values } : {}),
    ...(row.max_values !== undefined ? { max_values: row.max_values } : {}),
    ...(row.disabled ? { disabled: true } : {}),
  };
}

function optionToJson(option: SelectOption) {
  return {
    label: option.label,
    value: option.value,
    ...(option.description ? { description: option.description } : {}),
    ...(option.emoji ? { emoji: emojiToJson(option.emoji) } : {}),
    ...(option.default ? { default: true } : {}),
  };
}

/** Disblock's component rows as Discord's action rows. */
export function componentRowsToJson(rows: ActionRowSpec[]): DiscordActionRowJson[] {
  return rows.map((row) => {
    switch (row.type) {
      case "buttons":
        return { type: 1, components: row.buttons.map(buttonToJson) };
      case "select_menu":
        return {
          type: 1,
          components: [
            {
              type: 3,
              custom_id: row.id,
              options: row.options.map(optionToJson),
              ...(row.placeholder ? { placeholder: row.placeholder } : {}),
              ...selectBounds(row),
            },
          ],
        };
      case "entity_select_menu":
        return {
          type: 1,
          components: [
            {
              type: ENTITY_SELECT_CODES[row.kind],
              custom_id: row.id,
              ...(row.placeholder ? { placeholder: row.placeholder } : {}),
              ...selectBounds(row),
              ...(row.kind === "channel" && row.channel_types?.length
                ? { channel_types: row.channel_types.map((kind) => CHANNEL_TYPE_CODES[kind]) }
                : {}),
            },
          ],
        };
    }
  });
}

/** A whole message, as a bot or a webhook sends it. Empty parts are left out. */
export function messageToJson(
  message: { content: string; embeds?: Embed[]; components?: ActionRowSpec[] },
  sentAt: Date,
): DiscordMessageJson {
  const json: DiscordMessageJson = {};
  if (message.content.trim()) json.content = message.content;
  if (message.embeds?.length) json.embeds = message.embeds.map((e) => embedToJson(e, sentAt));
  if (message.components?.length) json.components = componentRowsToJson(message.components);
  return json;
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function nested(value: unknown, key: string): string | undefined {
  return isObject(value) ? text(value[key]) : undefined;
}

function emoji(value: unknown): string | undefined {
  return isObject(value) && typeof value.name === "string"
    ? emojiFromJson({
        name: value.name,
        id: text(value.id),
        animated: value.animated === true,
      })
    : undefined;
}

/** A Discord embed as Disblock keeps it. Unknown keys are dropped. */
export function embedFromJson(json: unknown): Embed {
  if (!isObject(json)) {
    throw new DiscordJsonReadError("not_a_message");
  }
  const authorName = nested(json.author, "name");
  const footerText = nested(json.footer, "text");
  const color = typeof json.color === "number" ? colorIntToHex(json.color) : null;
  return {
    title: text(json.title),
    url: text(json.url),
    description: text(json.description),
    color: color ?? undefined,
    author: authorName
      ? {
          name: authorName,
          url: nested(json.author, "url"),
          icon_url: nested(json.author, "icon_url"),
        }
      : undefined,
    footer: footerText
      ? { text: footerText, icon_url: nested(json.footer, "icon_url") }
      : undefined,
    thumbnail_url: nested(json.thumbnail, "url"),
    image_url: nested(json.image, "url"),
    fields: Array.isArray(json.fields)
      ? json.fields.filter(isObject).map((field) => ({
          name: text(field.name) ?? "",
          value: text(field.value) ?? "",
          inline: field.inline === true,
        }))
      : [],
    timestamp: typeof json.timestamp === "string",
  };
}

const BUTTON_STYLES_BY_CODE: Record<number, ButtonStyle> = {
  1: "primary",
  2: "secondary",
  3: "success",
  4: "danger",
};

const ENTITY_SELECT_BY_CODE: Record<number, EntitySelectKind> = {
  5: "user",
  6: "role",
  7: "mentionable",
  8: "channel",
};

const CHANNEL_TYPES_BY_CODE: Record<number, ChannelFilter> = {
  0: "text",
  2: "voice",
  4: "category",
  5: "announcement",
  13: "stage",
  15: "forum",
  16: "media",
};

function buttonFromJson(json: JsonObject): ButtonSpec | null {
  const label = text(json.label);
  const common = {
    ...(label ? { label } : {}),
    ...(emoji(json.emoji) ? { emoji: emoji(json.emoji) } : {}),
    disabled: json.disabled === true,
  };
  if (json.style === 5) {
    const url = text(json.url);
    return url ? { type: "link", url, ...common } : null;
  }
  const style = typeof json.style === "number" ? BUTTON_STYLES_BY_CODE[json.style] : undefined;
  const id = text(json.custom_id);
  return style && id ? { type: "action", id, style, ...common } : null;
}

/**
 * Discord's action rows as Disblock's rows: buttons and text select menus. Rows Disblock
 * cannot express, such as premium buttons, are dropped.
 */
export function componentRowsFromJson(json: unknown): ActionRowSpec[] {
  if (!Array.isArray(json)) {
    return [];
  }
  const rows: ActionRowSpec[] = [];
  for (const row of json) {
    if (!isObject(row) || !Array.isArray(row.components)) {
      continue;
    }
    const components = row.components.filter(isObject);
    const select = components.find((component) => component.type === 3);
    const id = select ? text(select.custom_id) : undefined;
    if (select && id) {
      rows.push({
        type: "select_menu",
        id,
        placeholder: text(select.placeholder),
        min_values: typeof select.min_values === "number" ? select.min_values : undefined,
        max_values: typeof select.max_values === "number" ? select.max_values : undefined,
        disabled: select.disabled === true,
        options: Array.isArray(select.options)
          ? select.options.filter(isObject).map((option) => ({
              label: text(option.label) ?? "",
              value: text(option.value) ?? "",
              description: text(option.description),
              emoji: emoji(option.emoji),
              default: option.default === true,
            }))
          : [],
      });
      continue;
    }
    const entitySelect = components.find(
      (component) => typeof component.type === "number" && component.type in ENTITY_SELECT_BY_CODE,
    );
    const entityId = entitySelect ? text(entitySelect.custom_id) : undefined;
    if (entitySelect && entityId) {
      const kind = ENTITY_SELECT_BY_CODE[entitySelect.type as number]!;
      const channelTypes =
        kind === "channel" && Array.isArray(entitySelect.channel_types)
          ? entitySelect.channel_types
              .map((code) => (typeof code === "number" ? CHANNEL_TYPES_BY_CODE[code] : undefined))
              .filter((value): value is ChannelFilter => value !== undefined)
          : undefined;
      rows.push({
        type: "entity_select_menu",
        id: entityId,
        kind,
        placeholder: text(entitySelect.placeholder),
        min_values:
          typeof entitySelect.min_values === "number" ? entitySelect.min_values : undefined,
        max_values:
          typeof entitySelect.max_values === "number" ? entitySelect.max_values : undefined,
        disabled: entitySelect.disabled === true,
        ...(channelTypes?.length ? { channel_types: channelTypes } : {}),
      });
      continue;
    }
    const buttons = components
      .filter((component) => component.type === 2)
      .map(buttonFromJson)
      .filter((button) => button !== null);
    if (buttons.length > 0) {
      rows.push({ type: "buttons", buttons });
    }
  }
  return rows;
}

/**
 * A message pasted as JSON: a full message, or one embed alone. Throws a
 * `DiscordJsonReadError` the page explains.
 */
export function messageFromJson(source: string): {
  content: string;
  embeds: Embed[];
  components: ActionRowSpec[];
} {
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    throw new DiscordJsonReadError("invalid_json");
  }
  if (!isObject(json)) {
    throw new DiscordJsonReadError("not_a_message");
  }
  if (Array.isArray(json.embeds) || "content" in json || "components" in json) {
    return {
      content: text(json.content) ?? "",
      embeds: Array.isArray(json.embeds) ? json.embeds.map(embedFromJson) : [],
      components: componentRowsFromJson(json.components),
    };
  }
  const looksLikeEmbed = ["title", "description", "fields", "author", "footer", "image"].some(
    (key) => key in json,
  );
  if (!looksLikeEmbed) {
    throw new DiscordJsonReadError("not_a_message");
  }
  return { content: "", embeds: [embedFromJson(json)], components: [] };
}
