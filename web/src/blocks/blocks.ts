import * as Blockly from "blockly";
import type { Locale } from "../i18n/locales.ts";
import { registerBotCanvases } from "./botCanvases.ts";
import { registerBotLanguages } from "./botLanguages.ts";
import { registerCanvasBlock } from "./canvasBlock.ts";
import { registerCalendar } from "./calendarDays.ts";
import { registerChoicesField } from "./choicesField.ts";
import { registerColorField } from "./colorField.ts";
import { registerCollections } from "./collections.ts";
import { registerConnections } from "./connections.ts";
import { defaultText } from "./defaultTexts.ts";
import { registerDiscordPickerField } from "./discordPicker.ts";
import { sayIn } from "../lib/say.ts";
import { symbolOf } from "./discordSymbols.ts";
import { fieldHint } from "./fieldHints.ts";
import { registerImageField } from "./imageField.ts";
import { registerTextFields } from "./multilineField.ts";
import { registerOptionKinds } from "./optionKinds.ts";
import { registerTypedFields } from "./typedFields.ts";
import { registerTranslationsField } from "./translationsField.ts";
import { triggerBlocks } from "./definitions/triggers.ts";
import { actionBlocks } from "./definitions/actions.ts";
import { messageBlocks } from "./definitions/messages.ts";
import { moderationBlocks } from "./definitions/moderation.ts";
import { logicBlocks } from "./definitions/logic.ts";
import { valueBlocks } from "./definitions/values.ts";
import { variableBlocks } from "./definitions/variables.ts";
import { flowBlocks } from "./definitions/flow.ts";
import { NAME_EXTENSION, SUBCOMMAND_EXTENSION, VARIABLE_EXTENSION } from "./definitions/shared.ts";
import { type BlockArg, blockLines, blocklyMessage, optionLabel } from "./language/index.ts";
import { BLOCK_PLACES } from "./palette.ts";
import { isImageField, textUse } from "./textFields.ts";
import { VALUE_SIGNATURES, slotCheck, slotType } from "./valueTypes.ts";
import { blockLocale, setBlockLocale } from "./wording.ts";
import { blocklyMessages, loadBlocklyMessages } from "./blocklyMessages.ts";

/**
 * Variable names: lowercase letters, digits and `_`, 32 characters at most. Accented letters
 * keep their base letter, and spaces, dashes and apostrophes become `_`.
 */
export function sanitizeVariable(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .replace(/[\s'’-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 32);
}

/** Discord names: lowercase letters, digits, `-` and `_`, 32 characters at most. */
export function sanitizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 32);
}

/** A block's fields and inputs, line by line (`args0`, `args1`…), without its words. */
export interface BlockStructure {
  type: string;
  tooltip: string;
  previousStatement?: string | readonly string[] | null;
  [property: string]: unknown;
}

/** Every block, by what it is made of: its wording, colour and value types are added per language. */
export const blockStructures: readonly BlockStructure[] = [
  ...triggerBlocks,
  ...actionBlocks,
  ...messageBlocks,
  ...moderationBlocks,
  ...logicBlocks,
  ...valueBlocks,
  ...variableBlocks,
  ...flowBlocks,
];

/** The fields and inputs of each line of a block. */
export function blockArgs(structure: BlockStructure): BlockArg[][] {
  return blockLines(structure.type, "en").map(
    (_line, index) => (structure[`args${index}`] as BlockArg[] | undefined) ?? [],
  );
}

/**
 * A field as it is drawn: switches for yes/no, numbers apart from texts, and what to type in the
 * empty ones. Texts with variables offer them, and those that name something on Discord read it
 * from a pasted mention or link.
 */
function typedField(blockType: string, arg: BlockArg, locale: Locale): object {
  const name = arg.name ?? "";
  switch (arg.type) {
    case "field_checkbox":
      return { ...arg, type: "field_switch" };
    case "field_number":
      return { ...arg, type: "field_local_number", locale };
    case "field_canvas":
    case "field_choices":
    case "field_translations":
      return { ...arg, locale };
    case "field_input": {
      if (isImageField(blockType, name)) {
        return {
          ...arg,
          type: "field_image_address",
          hint: fieldHint(blockType, arg.type, name, locale),
          locale,
        };
      }
      const use = textUse(blockType, name);
      return {
        ...arg,
        type: use === null || use === "fixed" ? "field_typed_text" : "field_template_text",
        hint: fieldHint(blockType, arg.type, name, locale),
        symbol: symbolOf(name),
      };
    }
    case "field_discord_resource":
      return {
        ...arg,
        hint: fieldHint(blockType, arg.type, name, locale),
        symbol: symbolOf(name),
      };
    case "field_hex_color":
    case "field_multiline_text":
    case "field_optional_number":
      return { ...arg, hint: fieldHint(blockType, arg.type, name, locale), locale };
    default:
      return arg;
  }
}

/** A block as Blockly defines it, in one language. */
function blocklyDefinition(structure: BlockStructure, locale: Locale): Record<string, unknown> {
  const { type } = structure;
  const place = BLOCK_PLACES.get(type);
  if (!place) {
    throw new Error(`Block "${type}" is missing from the palette`);
  }
  const definition: Record<string, unknown> = { ...structure, colour: place.colour };
  const output = VALUE_SIGNATURES[type]?.output;
  if (output !== undefined) {
    definition.output = output;
  }
  const args = blockArgs(structure);
  blockLines(type, locale).forEach((line, index) => {
    definition[`message${index}`] = blocklyMessage(line, args[index]);
    definition[`args${index}`] = args[index].map((part) => {
      const arg = part.text ? { ...part, text: defaultText(part.text, locale) } : part;
      const name = arg.name ?? "";
      if (arg.options) {
        return {
          ...arg,
          options: arg.options.map(([label, value]) => [
            optionLabel(type, name, label, locale),
            value,
          ]),
        };
      }
      const slot = arg.type === "input_value" ? slotType(type, name) : null;
      return slot ? { ...arg, check: slotCheck(slot) } : typedField(type, arg, locale);
    });
  });
  return definition;
}

let registered = false;
let definedLocale: Locale | null = null;

/** Zoom the canvas opens at, and the fixed zoom of the toolbox flyout. */
export const CANVAS_START_SCALE = 0.85;

/** Toolbox rows show their category colour as a small swatch instead of Blockly's side bar. */
class DisblockToolboxCategory extends Blockly.ToolboxCategory {
  protected override addColourBorder_(colour: string): void {
    this.rowDiv_?.style.setProperty("--category-colour", colour);
  }
}

/**
 * The toolbox flyout keeps one size: Blockly otherwise scales it with the canvas zoom, so
 * zooming in on the workspace blew the block palette up as well.
 */
class DisblockToolboxFlyout extends Blockly.VerticalFlyout {
  override getFlyoutScale(): number {
    return CANVAS_START_SCALE;
  }
}

/**
 * Defines Disblock's blocks in one language. Calling it again with another language changes the
 * blocks created from then on: a workspace keeps its blocks' words until it is loaded again.
 */
export function registerBlocks(locale: Locale = blockLocale()): void {
  registerParts();
  if (definedLocale === locale) {
    return;
  }
  for (const { type } of blockStructures) {
    delete Blockly.Blocks[type];
  }
  Blockly.common.defineBlocksWithJsonArray(
    blockStructures.map((structure) => blocklyDefinition(structure, locale)),
  );
  definedLocale = locale;
  setBlockLocale(locale);
  // Blockly's own menus (duplicate, collapse, delete…) read their words when they open: a
  // language whose file is still loading shows them in English until it arrives, or for good
  // when it cannot be fetched.
  Blockly.setLocale(blocklyMessages(locale));
  loadBlocklyMessages(locale).then(
    () => {
      if (definedLocale === locale) {
        Blockly.setLocale(blocklyMessages(locale));
      }
    },
    () => undefined,
  );
}

/** Registers the fields, extensions and palette parts the blocks use, once per page load. */
function registerParts(): void {
  if (registered) {
    return;
  }
  Blockly.registry.register(
    Blockly.registry.Type.TOOLBOX_ITEM,
    Blockly.ToolboxCategory.registrationName,
    DisblockToolboxCategory,
    true,
  );
  Blockly.registry.register(
    Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX,
    Blockly.registry.DEFAULT,
    DisblockToolboxFlyout,
    true,
  );
  registerConnections();
  registerCollections();
  registerDiscordPickerField();
  registerColorField();
  registerTypedFields();
  registerTextFields();
  registerImageField();
  registerChoicesField();
  registerOptionKinds();
  registerCalendar();
  registerTranslationsField();
  registerBotLanguages();
  registerCanvasBlock();
  registerBotCanvases();
  if (!Blockly.Extensions.isRegistered(NAME_EXTENSION)) {
    Blockly.Extensions.register(NAME_EXTENSION, function (this: Blockly.Block) {
      this.getField("NAME")?.setValidator((value: string) => sanitizeName(value) || null);
    });
  }
  if (!Blockly.Extensions.isRegistered(SUBCOMMAND_EXTENSION)) {
    Blockly.Extensions.register(SUBCOMMAND_EXTENSION, function (this: Blockly.Block) {
      this.getField("COMMAND")?.setValidator((value: string) => sanitizeName(value) || null);
      this.getField("SUBCOMMAND")?.setValidator((value: string) => sanitizeName(value) || null);
      this.getField("GROUP")?.setValidator((value: string) =>
        value.trim() ? sanitizeName(value) || null : "",
      );
    });
  }
  if (!Blockly.Extensions.isRegistered(VARIABLE_EXTENSION)) {
    Blockly.Extensions.register(VARIABLE_EXTENSION, function (this: Blockly.Block) {
      this.getField("NAME")?.setValidator((value: string) => sanitizeVariable(value) || null);
    });
  }
  registered = true;
}

export const CANVAS_COLOURS = {
  night: {
    workspace: "#0f100e",
    toolbox: "#151713",
    toolboxInk: "#eef0e8",
    flyout: "#1c1e1a",
    flyoutInk: "#a5aa9c",
    scrollbar: "#41463c",
    insertion: "#eef0e8",
    cursor: "#c6f135",
    grid: "#252822",
  },
  day: {
    workspace: "#f3f4ee",
    toolbox: "#f9faf6",
    toolboxInk: "#151713",
    flyout: "#ffffff",
    flyoutInk: "#585e52",
    scrollbar: "#c3c8b8",
    insertion: "#151713",
    cursor: "#4a6500",
    grid: "#dfe2d7",
  },
} as const;

/** The Blockly theme for the app's Night or Day theme. */
export function createBlocklyTheme(theme: keyof typeof CANVAS_COLOURS): Blockly.Theme {
  const colours = CANVAS_COLOURS[theme];
  return Blockly.Theme.defineTheme(`disblock_${theme}`, {
    name: `disblock_${theme}`,
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: colours.workspace,
      toolboxBackgroundColour: colours.toolbox,
      toolboxForegroundColour: colours.toolboxInk,
      flyoutBackgroundColour: colours.flyout,
      flyoutForegroundColour: colours.flyoutInk,
      flyoutOpacity: 1,
      scrollbarColour: colours.scrollbar,
      scrollbarOpacity: 0.7,
      insertionMarkerColour: colours.insertion,
      insertionMarkerOpacity: 0.25,
      cursorColour: colours.cursor,
      selectedGlowColour: colours.cursor,
    },
    fontStyle: {
      family: '"Instrument Sans Variable", system-ui, sans-serif',
      weight: "600",
      size: 12,
    },
  });
}

/** Shown in a bot's editor until its owner saves something. */
export const starterWorkspace = (locale: Locale) => ({
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "ping",
          DESCRIPTION: sayIn(locale)("Check that the bot is alive", "Vérifier que le bot répond"),
          PERMISSION: "EVERYONE",
          CONTEXTS: "guild",
          INSTALLATION: "guild_install",
          NSFW: "FALSE",
        },
        inputs: {
          ACTIONS: {
            block: { type: "reply", fields: { CONTENT: "Pong! 🏓", EPHEMERAL: false } },
          },
        },
      },
    ],
  },
});
