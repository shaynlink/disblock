import * as Blockly from "blockly";
import { registerColorField } from "./colorField.ts";
import { registerDiscordPickerField } from "./discordPicker.ts";
import { registerMultilineField } from "./multilineField.ts";
import { triggerBlocks } from "./definitions/triggers.ts";
import { actionBlocks } from "./definitions/actions.ts";
import { messageBlocks } from "./definitions/messages.ts";
import { moderationBlocks } from "./definitions/moderation.ts";
import { logicBlocks } from "./definitions/logic.ts";
import { valueBlocks } from "./definitions/values.ts";
import { variableBlocks } from "./definitions/variables.ts";
import { flowBlocks } from "./definitions/flow.ts";
import { NAME_EXTENSION, SUBCOMMAND_EXTENSION, VARIABLE_EXTENSION } from "./definitions/shared.ts";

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

const definitions = [
  ...triggerBlocks,
  ...actionBlocks,
  ...messageBlocks,
  ...moderationBlocks,
  ...logicBlocks,
  ...valueBlocks,
  ...variableBlocks,
  ...flowBlocks,
];

export const blockDefinitions = definitions;

let registered = false;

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

/** Define Disblock's blocks once per page load. */
export function registerBlocks(): void {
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
  registerDiscordPickerField();
  registerColorField();
  registerMultilineField();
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
  Blockly.common.defineBlocksWithJsonArray(definitions);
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
export const starterWorkspace = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "ping",
          DESCRIPTION: "Check that the bot is alive",
          PERMISSION: "EVERYONE",
          CONTEXTS: "guild",
          INSTALLATION: "guild_install",
          NSFW: "FALSE",
          NAME_LOCALIZATIONS: "{}",
          DESCRIPTION_LOCALIZATIONS: "{}",
        },
        inputs: {
          ACTIONS: {
            block: { type: "reply", fields: { CONTENT: "Pong! 🏓", EPHEMERAL: false } },
          },
        },
      },
    ],
  },
};
