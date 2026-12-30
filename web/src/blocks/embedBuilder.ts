import type * as Blockly from "blockly";
import type { PendingComponentsSpec } from "../discord/components.ts";
import type { PendingCommandSpec } from "../discord/slashCommand.ts";
import { type DiscordTimestampStyle, discordTimestampToken } from "../discord/snowflake.ts";
import type { ButtonStyle, CommandOption, ComponentRow, Embed } from "../types.ts";

import type { Say } from "../lib/say.ts";
export { type DiscordTimestampStyle, discordTimestampToken };

const VALID_BUTTON_STYLES: ReadonlySet<ButtonStyle> = new Set([
  "primary",
  "secondary",
  "success",
  "danger",
]);

export interface EmbedDraftField {
  name: string;
  value: string;
  inline: boolean;
}

export interface EmbedDraftButton {
  label: string;
  style: ButtonStyle;
  id: string;
}

export interface EmbedDraftSpec {
  actionKind: "reply_rich" | "send_rich_message";
  channelId: string;
  ephemeral: boolean;
  content: string;
  title: string;
  /** Makes the title a link. */
  titleUrl: string;
  description: string;
  color: string;
  timestamp: boolean;
  authorName: string;
  authorUrl: string;
  authorIconUrl: string;
  footerText: string;
  footerIconUrl: string;
  thumbnailUrl: string;
  imageUrl: string;
  fields: EmbedDraftField[];
  buttons: EmbedDraftButton[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const DRAFT_TEXT_KEYS = [
  "channelId",
  "content",
  "title",
  "titleUrl",
  "description",
  "color",
  "authorName",
  "authorUrl",
  "authorIconUrl",
  "footerText",
  "footerIconUrl",
  "thumbnailUrl",
  "imageUrl",
] as const satisfies ReadonlyArray<keyof EmbedDraftSpec>;

/** Whether `value`, read back from storage, is a whole draft. */
export function isEmbedDraftSpec(value: unknown): value is EmbedDraftSpec {
  if (!isRecord(value)) {
    return false;
  }
  return (
    (value.actionKind === "reply_rich" || value.actionKind === "send_rich_message") &&
    typeof value.ephemeral === "boolean" &&
    typeof value.timestamp === "boolean" &&
    DRAFT_TEXT_KEYS.every((key) => typeof value[key] === "string") &&
    Array.isArray(value.fields) &&
    value.fields.every(
      (field) =>
        isRecord(field) &&
        typeof field.name === "string" &&
        typeof field.value === "string" &&
        typeof field.inline === "boolean",
    ) &&
    Array.isArray(value.buttons) &&
    value.buttons.every(
      (button) =>
        isRecord(button) &&
        typeof button.label === "string" &&
        typeof button.id === "string" &&
        VALID_BUTTON_STYLES.has(button.style as ButtonStyle),
    )
  );
}

/** The most buttons a draft keeps: one row of Discord components. */
export const MAX_DRAFT_BUTTONS = 5;

function trimmed(value: string): string | undefined {
  return value.trim() ? value.trim() : undefined;
}

/** The message a draft sends, as the previews and the JSON export read it. */
export function draftMessage(
  spec: EmbedDraftSpec,
  say: Say,
): {
  content: string;
  embeds: Embed[];
  components?: ComponentRow[];
} {
  const authorName = trimmed(spec.authorName);
  const footerText = trimmed(spec.footerText);
  const embed: Embed = {
    title: spec.title || undefined,
    url: trimmed(spec.titleUrl),
    description: spec.description || undefined,
    color: spec.color || "#5865F2",
    timestamp: spec.timestamp,
    author: authorName
      ? { name: authorName, url: trimmed(spec.authorUrl), icon_url: trimmed(spec.authorIconUrl) }
      : undefined,
    footer: footerText ? { text: footerText, icon_url: trimmed(spec.footerIconUrl) } : undefined,
    thumbnail_url: trimmed(spec.thumbnailUrl),
    image_url: trimmed(spec.imageUrl),
    fields: spec.fields
      .filter((field) => field.name.trim() || field.value.trim())
      .map((field) => ({
        name: field.name || say("Field", "Champ"),
        value: field.value || say("Value", "Valeur"),
        inline: field.inline,
      })),
  };
  const buttons = spec.buttons.slice(0, MAX_DRAFT_BUTTONS);
  return {
    content: spec.content,
    embeds: [embed],
    ...(buttons.length > 0
      ? {
          components: [
            {
              type: "buttons",
              buttons: buttons.map((button) => ({
                type: "action",
                id: button.id || "btn",
                label: button.label || say("Button", "Bouton"),
                style: button.style,
                disabled: false,
              })),
            },
          ],
        }
      : {}),
  };
}

/**
 * A draft from a message read elsewhere: its first embed and the action buttons of its rows.
 * What a draft cannot hold (more embeds, link buttons, select menus) is left out.
 */
export function draftFromMessage(
  base: EmbedDraftSpec,
  message: { content: string; embeds: Embed[]; components: ComponentRow[] },
): EmbedDraftSpec {
  const embed = message.embeds[0];
  const buttons = message.components
    .flatMap((row) => (row.type === "buttons" ? row.buttons : []))
    .flatMap((button) =>
      button.type === "action"
        ? [{ label: button.label ?? "", style: button.style, id: button.id }]
        : [],
    )
    .slice(0, MAX_DRAFT_BUTTONS);
  return {
    ...base,
    content: message.content,
    title: embed?.title ?? "",
    titleUrl: embed?.url ?? "",
    description: embed?.description ?? "",
    color: embed?.color ?? base.color,
    timestamp: embed?.timestamp ?? false,
    authorName: embed?.author?.name ?? "",
    authorUrl: embed?.author?.url ?? "",
    authorIconUrl: embed?.author?.icon_url ?? "",
    footerText: embed?.footer?.text ?? "",
    footerIconUrl: embed?.footer?.icon_url ?? "",
    thumbnailUrl: embed?.thumbnail_url ?? "",
    imageUrl: embed?.image_url ?? "",
    fields: embed?.fields.map((field) => ({ ...field })) ?? [],
    buttons,
  };
}

function chainBlockStates(
  items: Blockly.serialization.blocks.State[],
): Blockly.serialization.blocks.State | undefined {
  if (items.length === 0) {
    return undefined;
  }
  const cloned = items.map((item) => structuredClone(item));
  for (let i = 0; i < cloned.length - 1; i++) {
    cloned[i]!.next = { block: cloned[i + 1]! };
  }
  return cloned[0];
}

/**
 * Converts a visual rich-message + embed draft into a connected Blockly block tree
 * ready for `insertBlockState`.
 */
export function buildRichMessageBlockState(
  spec: EmbedDraftSpec,
  say: Say,
): Blockly.serialization.blocks.State {
  const parts: Blockly.serialization.blocks.State[] = [];

  if (spec.authorName.trim()) {
    parts.push({
      type: "embed_author",
      fields: {
        NAME: spec.authorName.trim(),
        ICON_URL: spec.authorIconUrl.trim(),
        URL: spec.authorUrl.trim(),
      },
    });
  }
  for (const field of spec.fields) {
    if (!field.name.trim() && !field.value.trim()) {
      continue;
    }
    parts.push({
      type: "embed_field",
      fields: {
        NAME: field.name.trim() || say("Field", "Champ"),
        VALUE: field.value.trim() || say("Value", "Valeur"),
        INLINE: field.inline,
      },
    });
  }
  if (spec.thumbnailUrl.trim()) {
    parts.push({
      type: "embed_thumbnail",
      fields: { URL: spec.thumbnailUrl.trim() },
    });
  }
  if (spec.imageUrl.trim()) {
    parts.push({
      type: "embed_image",
      fields: { URL: spec.imageUrl.trim() },
    });
  }
  if (spec.footerText.trim()) {
    parts.push({
      type: "embed_footer",
      fields: { TEXT: spec.footerText.trim(), ICON_URL: spec.footerIconUrl.trim() },
    });
  }
  if (spec.titleUrl.trim()) {
    parts.push({ type: "embed_url", fields: { URL: spec.titleUrl.trim() } });
  }

  const embedBlock: Blockly.serialization.blocks.State = {
    type: "embed",
    fields: {
      TITLE: spec.title,
      DESCRIPTION: spec.description,
      COLOR: /^#[0-9a-f]{6}$/i.test(spec.color.trim())
        ? spec.color.trim().toUpperCase()
        : "#5865F2",
      TIMESTAMP: spec.timestamp,
    },
    ...(parts.length > 0 ? { inputs: { PARTS: { block: chainBlockStates(parts)! } } } : {}),
  };

  const buttonBlocks: Blockly.serialization.blocks.State[] = spec.buttons
    .filter((btn) => btn.label.trim() || btn.id.trim())
    .slice(0, MAX_DRAFT_BUTTONS)
    .map((btn) => ({
      type: "component_button",
      fields: {
        LABEL: btn.label.trim() || say("Button", "Bouton"),
        STYLE: VALID_BUTTON_STYLES.has(btn.style) ? btn.style : "primary",
        ID: btn.id.trim() || "action_btn",
        EMOJI: "",
        DISABLED: false,
      },
    }));

  const inputs: NonNullable<Blockly.serialization.blocks.State["inputs"]> = {
    EMBEDS: { block: embedBlock },
  };
  if (buttonBlocks.length > 0) {
    inputs.COMPONENTS = { block: chainBlockStates(buttonBlocks)! };
  }

  if (spec.actionKind === "reply_rich") {
    return {
      type: "reply_rich",
      fields: { CONTENT: spec.content, EPHEMERAL: spec.ephemeral },
      inputs,
    };
  }

  return {
    type: "send_rich_message",
    fields: {
      CONTENT: spec.content,
      CHANNEL_ID: spec.channelId.trim() || "{channel.id}",
      REPLY_TO: "",
    },
    inputs,
  };
}

function componentRowsToBlockStates(rows: ComponentRow[]): Blockly.serialization.blocks.State[] {
  const blocks: Blockly.serialization.blocks.State[] = [];
  rows.forEach((row, index) => {
    if (row.type === "buttons") {
      if (index > 0 && rows[index - 1]?.type === "buttons") {
        blocks.push({ type: "component_new_row" });
      }
      for (const btn of row.buttons) {
        if (btn.type === "action") {
          blocks.push({
            type: "component_button",
            fields: {
              LABEL: btn.label ?? "",
              STYLE: VALID_BUTTON_STYLES.has(btn.style) ? btn.style : "primary",
              ID: btn.id,
              EMOJI: btn.emoji ?? "",
              DISABLED: btn.disabled,
            },
          });
        } else {
          blocks.push({
            type: "component_link_button",
            fields: {
              LABEL: btn.label ?? "",
              URL: btn.url,
              EMOJI: btn.emoji ?? "",
              DISABLED: btn.disabled,
            },
          });
        }
      }
      return;
    }

    if (row.type === "select_menu") {
      const optionBlocks: Blockly.serialization.blocks.State[] = row.options.map((opt) => ({
        type: "select_option",
        fields: {
          LABEL: opt.label,
          VALUE: opt.value,
          DESCRIPTION: opt.description ?? "",
          EMOJI: opt.emoji ?? "",
          DEFAULT: opt.default,
        },
      }));
      blocks.push({
        type: "component_select_menu",
        fields: {
          ID: row.id,
          PLACEHOLDER: row.placeholder ?? "",
          MIN: Math.max(1, row.min_values ?? 1),
          MAX: Math.max(1, row.max_values ?? 1),
          DISABLED: row.disabled,
        },
        ...(optionBlocks.length > 0
          ? { inputs: { OPTIONS: { block: chainBlockStates(optionBlocks)! } } }
          : {}),
      });
      return;
    }

    blocks.push({
      type: "component_entity_select_menu",
      fields: {
        KIND: row.kind,
        ID: row.id,
        PLACEHOLDER: row.placeholder ?? "",
        CHANNEL_FILTER:
          row.kind === "channel" && row.channel_types?.[0] ? row.channel_types[0] : "any",
        MIN: Math.max(1, row.min_values ?? 1),
        MAX: Math.max(1, row.max_values ?? 1),
        DISABLED: row.disabled,
      },
    });
  });
  return blocks;
}

/**
 * Converts a components builder draft into a `reply_rich` Blockly block tree ready for
 * `insertBlockState`.
 */
export function buildComponentsMessageBlockState(
  spec: PendingComponentsSpec,
  say: Say,
): Blockly.serialization.blocks.State {
  const componentBlocks = componentRowsToBlockStates(spec.rows);
  return {
    type: "reply_rich",
    fields: {
      CONTENT: spec.content.trim() || say("Choose an option:", "Choisissez une option :"),
      EPHEMERAL: false,
    },
    ...(componentBlocks.length > 0
      ? { inputs: { COMPONENTS: { block: chainBlockStates(componentBlocks)! } } }
      : {}),
  };
}

function commandOptionToBlockState(opt: CommandOption): Blockly.serialization.blocks.State {
  const choiceBlocks: Blockly.serialization.blocks.State[] = (opt.choices ?? []).map((choice) => ({
    type: "command_option_choice",
    fields: { NAME: choice.name, VALUE: choice.value },
  }));
  return {
    type: "command_option",
    fields: {
      NAME: opt.name,
      KIND: opt.kind,
      REQUIRED: opt.required,
      DESCRIPTION: opt.description,
      AUTOCOMPLETE: (opt.autocomplete ?? []).join(", "),
      MIN_VALUE: opt.min_value ?? "",
      MAX_VALUE: opt.max_value ?? "",
      MIN_LENGTH: opt.min_length ?? "",
      MAX_LENGTH: opt.max_length ?? "",
      CHANNEL_TYPES: (opt.channel_types ?? []).join(", "),
      FILE_TYPES: (opt.file_types ?? []).join(", "),
    },
    ...(choiceBlocks.length > 0
      ? { inputs: { CHOICES: { block: chainBlockStates(choiceBlocks)! } } }
      : {}),
  };
}

/**
 * Converts a slash command builder draft into one or more Blockly trigger blocks ready
 * for `insertBlockState`.
 */
export function buildSlashCommandBlockStates(
  spec: PendingCommandSpec,
  say: Say,
): Blockly.serialization.blocks.State[] {
  const defaultAction: Blockly.serialization.blocks.State = {
    type: "reply",
    fields: { CONTENT: say("Done!", "C'est fait !"), EPHEMERAL: false },
  };
  if (spec.kind === "slash_command") {
    const optionBlocks = spec.options.map(commandOptionToBlockState);
    return [
      {
        type: "slash_command",
        fields: {
          NAME: spec.name,
          DESCRIPTION: spec.description,
          PERMISSION: (spec.default_permission ?? "everyone").toUpperCase(),
        },
        inputs: {
          ...(optionBlocks.length > 0
            ? { OPTIONS: { block: chainBlockStates(optionBlocks)! } }
            : {}),
          ACTIONS: { block: structuredClone(defaultAction) },
        },
      },
    ];
  }

  return spec.triggers.map((trigger) => {
    const optionBlocks = trigger.options.map(commandOptionToBlockState);
    return {
      type: "slash_subcommand",
      fields: {
        COMMAND: trigger.command,
        GROUP: trigger.group ?? "",
        SUBCOMMAND: trigger.subcommand,
        DESCRIPTION: trigger.description,
      },
      inputs: {
        ...(optionBlocks.length > 0 ? { OPTIONS: { block: chainBlockStates(optionBlocks)! } } : {}),
        ACTIONS: { block: structuredClone(defaultAction) },
      },
    };
  });
}
