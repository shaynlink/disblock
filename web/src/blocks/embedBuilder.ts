import type * as Blockly from "blockly";
import type { ButtonStyle } from "../types.ts";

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
  description: string;
  color: string;
  timestamp: boolean;
  authorName: string;
  footerText: string;
  thumbnailUrl: string;
  imageUrl: string;
  fields: EmbedDraftField[];
  buttons: EmbedDraftButton[];
}

export type DiscordTimestampStyle = "R" | "F" | "f" | "D" | "t";

/** Builds a Discord native dynamic timestamp token (`<t:UNIX:STYLE>`). */
export function discordTimestampToken(
  unixSeconds: number,
  style: DiscordTimestampStyle = "R",
): string {
  return `<t:${Math.floor(unixSeconds)}:${style}>`;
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
): Blockly.serialization.blocks.State {
  const parts: Blockly.serialization.blocks.State[] = [];

  if (spec.authorName.trim()) {
    parts.push({
      type: "embed_author",
      fields: { NAME: spec.authorName.trim(), ICON_URL: "", URL: "" },
    });
  }
  for (const field of spec.fields) {
    if (!field.name.trim() && !field.value.trim()) {
      continue;
    }
    parts.push({
      type: "embed_field",
      fields: {
        NAME: field.name.trim() || "Field",
        VALUE: field.value.trim() || "Value",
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
      fields: { TEXT: spec.footerText.trim(), ICON_URL: "" },
    });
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
    .slice(0, 5)
    .map((btn) => ({
      type: "component_button",
      fields: {
        LABEL: btn.label.trim() || "Button",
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
