import * as Blockly from "blockly";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { fileTypeOf } from "./choicesField.ts";
import { readHexColour } from "./colorField.ts";
import { readSymbol, symbolOf } from "./discordSymbols.ts";
import { generateProgram } from "./generate.ts";
import { loadProgram } from "./slotFields.ts";
import { TextVariables } from "./textVariables.ts";
import { typedSlotNumber, withDecimalPoint } from "./typedValue.ts";
import { isValidDiscordEmoji } from "./validate.ts";

const ID = "123456789012345678";

describe("Discord symbols", () => {
  it.each([
    ["channel", `<#${ID}>`, ID],
    ["channel", `https://discord.com/channels/987654321098765432/${ID}`, ID],
    ["channel", `https://discord.com/channels/987654321098765432/${ID}/876543210987654321`, ID],
    ["role", `<@&${ID}>`, ID],
    ["member", `<@${ID}>`, ID],
    ["member", `<@!${ID}>`, ID],
    ["message", `https://ptb.discord.com/channels/@me/987654321098765432/${ID}`, ID],
    ["event", `https://discord.com/events/987654321098765432/${ID}`, ID],
    ["customEmoji", `<a:party:${ID}>`, ID],
    ["invite", "https://discord.gg/disblock", "disblock"],
    ["emoji", ":tada:", "🎉"],
  ] as const)("reads a %s from %s", (symbol, typed, value) => {
    expect(readSymbol(symbol, typed)).toBe(value);
  });

  it("keeps what it does not recognise as typed", () => {
    expect(readSymbol("channel", "{channel.id}")).toBe("{channel.id}");
    expect(readSymbol("channel", `<@&${ID}>`)).toBe(`<@&${ID}>`);
    expect(readSymbol("emoji", ":not_an_emoji:")).toBe(":not_an_emoji:");
    expect(readSymbol("emoji", `<:party:${ID}>`)).toBe(`<:party:${ID}>`);
  });

  it("knows what a field names", () => {
    expect(symbolOf("SOURCE_CHANNEL_ID")).toBe("channel");
    expect(symbolOf("REPLY_TO")).toBe("message");
    expect(symbolOf("TITLE")).toBeNull();
  });

  it("takes keycap emojis, but not digits", () => {
    expect(isValidDiscordEmoji("1️⃣")).toBe(true);
    expect(isValidDiscordEmoji("1")).toBe(false);
  });
});

describe("typed values", () => {
  it("reads a decimal comma, and the thousands of English", () => {
    expect(withDecimalPoint("1,5", "fr")).toBe("1.5");
    expect(withDecimalPoint("1,500", "fr")).toBe("1.500");
    expect(withDecimalPoint("1,500", "en")).toBe("1,500");
    expect(withDecimalPoint("1,5", "en")).toBe("1.5");
  });

  it("reads file types as Discord filters them", () => {
    expect(["pdf", ".PDF", "*.pdf", "application/pdf"].map(fileTypeOf)).toEqual(
      Array(4).fill(".pdf"),
    );
    expect(["image", "image/*"].map(fileTypeOf)).toEqual(["image", "image"]);
    expect(["", "a b", "application/x-unknown"].map(fileTypeOf)).toEqual([null, null, null]);
  });

  it("reads colours with or without their sign", () => {
    expect(readHexColour("5865f2")).toBe("#5865f2");
    expect(readHexColour("#fa0")).toBe("#ffaa00");
    expect(readHexColour("blue")).toBeNull();
  });
});

describe("fields on blocks", () => {
  let workspace: Blockly.Workspace;

  beforeEach(() => {
    registerBlocks("en");
    workspace = new Blockly.Workspace();
  });

  afterEach(() => workspace.dispose());

  const option = (fields: Record<string, unknown>) => {
    loadProgram(
      {
        blocks: {
          blocks: [
            {
              type: "slash_command",
              inputs: {
                OPTIONS: { block: { type: "command_option", id: "option", fields } },
                ACTIONS: {
                  block: {
                    type: "reply",
                    next: { block: { type: "react", id: "react", fields: { EMOJI: "👍" } } },
                  },
                },
              },
            },
          ],
        },
      },
      workspace,
    );
    return workspace.getBlockById("option")!;
  };
  const shown = (block: Blockly.Block) =>
    ["AUTOCOMPLETE", "MIN_VALUE", "MIN_LENGTH", "CHANNEL_TYPES", "FILE_TYPES"].filter((name) =>
      block.getField(name)!.isVisible(),
    );
  const sentOption = () => {
    const { trigger } = generateProgram(workspace).handlers[0]!;
    return trigger.type === "slash_command" ? trigger.options[0] : undefined;
  };

  it("only shows and sends the limits of an option's type", () => {
    const block = option({
      NAME: "message",
      KIND: "string",
      MIN_LENGTH: "2",
      MIN_VALUE: "5",
      CHANNEL_TYPES: "text",
      FILE_TYPES: "image, .pdf",
    });
    expect(shown(block)).toEqual(["AUTOCOMPLETE", "MIN_LENGTH"]);
    expect(sentOption()).toMatchObject({ kind: "string", min_length: "2" });
    expect(sentOption()).not.toHaveProperty("min_value");
    expect(sentOption()).not.toHaveProperty("channel_types");
    expect(sentOption()).not.toHaveProperty("file_types");

    block.setFieldValue("attachment", "KIND");
    expect(shown(block)).toEqual(["FILE_TYPES"]);
    expect(sentOption()).toMatchObject({ file_types: ["image", ".pdf"] });
    expect(sentOption()).not.toHaveProperty("min_length");
  });

  it("refuses text where a number goes", () => {
    const block = option({ NAME: "amount", KIND: "integer", MIN_VALUE: "5" });
    block.setFieldValue("many", "MIN_VALUE");
    expect(block.getFieldValue("MIN_VALUE")).toBe("5");
    block.setFieldValue("", "MIN_VALUE");
    expect(block.getFieldValue("MIN_VALUE")).toBe("");
  });

  it("reads variables in the emoji of an action", () => {
    option({ NAME: "emoji", KIND: "string" });
    const react = workspace.getBlockById("react")!;
    const texts = new TextVariables(workspace, "en");
    expect(texts.read(react, "EMOJI", "{option.emoji}")).toMatchObject([{ problem: null }]);
    expect(texts.read(react, "EMOJI", "{option.emojy}")).toMatchObject([
      { problem: { kind: "unknownOption" } },
    ]);
  });

  it("tells a number from a text in a slot that takes both", () => {
    const list = Blockly.serialization.blocks.append({ type: "value_list_of" }, workspace);
    const field = list.inputList.find((input) => input.connection)!.connection!;
    field.setShadowState({ type: "value_text", fields: { TEXT: "5" } });
    const typed = field.targetBlock()!;
    expect(typedSlotNumber(typed)).toBe(5);
    typed.setFieldValue("007", "TEXT");
    expect(typedSlotNumber(typed)).toBeNull();
  });
});
