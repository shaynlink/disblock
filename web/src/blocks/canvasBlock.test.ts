import * as Blockly from "blockly";
import { describe, expect, it } from "vite-plus/test";
import type { BotCanvas } from "../canvas/canvas.ts";
import { makeCanvas } from "../canvas/presets.ts";
import { registerBlocks } from "./blocks.ts";
import { botCanvases, canvasBlocks, setBotCanvases } from "./botCanvases.ts";
import { canvasCommand, hostCanvasStudio } from "./canvasBlock.ts";
import { generateProgram } from "./generate.ts";
import { getPreviewMessages } from "./preview.ts";
import { loadProgram } from "./slotFields.ts";
import { botTemplates, type BotTemplate } from "./templates.ts";
import { insertTemplate } from "./templateInsert.ts";
import { validateWorkspace } from "./validate.ts";

const BOT_TEMPLATES = botTemplates("en");

function setUp(canvas: BotCanvas = makeCanvas("rank", "en")) {
  registerBlocks();
  const workspace = new Blockly.Workspace();
  setBotCanvases(workspace, [canvas]);
  Blockly.serialization.blocks.append(canvasCommand(workspace, canvas, "Shows a rank"), workspace);
  const [block] = canvasBlocks(workspace);
  return { workspace, canvas, block };
}

/** Blockly tells of changes, and records them to undo, a moment later. */
function events(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function slots(block: Blockly.Block): string[] {
  return block.inputList
    .filter(({ name }) => name.startsWith("ARG_"))
    .map((input) => String(input.fieldRow.at(0)?.getText()));
}

function give(block: Blockly.Block, argId: string, text: string): void {
  const value = block.workspace.newBlock("value_text");
  value.setFieldValue(text, "TEXT");
  const { outputConnection } = value;
  if (outputConnection) {
    block.getInput(`ARG_${argId}`)?.connection?.connect(outputConnection);
  }
}

describe("image block", () => {
  it("has a slot for each argument, and follows them", () => {
    const { workspace, canvas, block } = setUp();
    expect(slots(block)).toEqual(["name", "avatar", "level", "xp", "goal", "accent"]);
    const xp = canvas.args[3];
    give(block, xp.id, "42");
    setBotCanvases(workspace, [
      {
        ...canvas,
        args: [{ ...xp, name: "points" }, ...canvas.args.slice(0, 2)],
      },
    ]);
    expect(slots(block)).toEqual(["points", "name", "avatar"]);
    expect(block.getInputTargetBlock(`ARG_${xp.id}`)?.getFieldValue("TEXT")).toBe("42");
  });

  it("undoes the change of a canvas with that of its blocks", async () => {
    const { workspace, canvas, block } = setUp();
    await events();
    workspace.clearUndo();
    setBotCanvases(workspace, [{ ...canvas, name: "Other", args: canvas.args.slice(0, 1) }]);
    expect(slots(block)).toEqual(["name"]);
    await events();
    workspace.undo(false);
    expect(botCanvases(workspace)[0].name).toBe(canvas.name);
    expect(slots(block)).toHaveLength(6);
    await events();
    workspace.undo(true);
    expect(botCanvases(workspace)[0].name).toBe("Other");
    expect(slots(block)).toEqual(["name"]);
  });

  it("is saved and loaded with the canvases", () => {
    const { workspace, canvas } = setUp();
    const saved = Blockly.serialization.workspaces.save(workspace);
    const other = new Blockly.Workspace();
    loadProgram(JSON.parse(JSON.stringify(saved)), other);
    expect(botCanvases(other)).toEqual([canvas]);
    expect(generateProgram(other)).toEqual(generateProgram(workspace));
  });

  it("publishes only what the bot needs, for the canvases that are sent", () => {
    const { workspace, canvas, block } = setUp();
    give(block, canvas.args[3].id, "42");
    setBotCanvases(workspace, [...botCanvases(workspace), makeCanvas("welcome", "en")]);
    const program = generateProgram(workspace);
    expect(program.canvases?.map(({ id }) => id)).toEqual([canvas.id]);
    expect(program.canvases?.[0].args[0]).toEqual({
      name: "name",
      kind: "text",
      default: "{user.name}",
    });
    expect(program.handlers[0].actions[0]).toMatchObject({
      attachments: [
        {
          filename: "rank.webp",
          canvas: { id: canvas.id, args: { xp: { type: "text", value: "42" } } },
        },
      ],
    });
    block.unplug();
    block.dispose();
    expect(generateProgram(workspace).canvases ?? []).toEqual([]);
  });

  it("shows the image in the preview, with the values of the block", () => {
    const { workspace, canvas, block } = setUp();
    give(block, canvas.args[3].id, "50");
    const [message] = getPreviewMessages(generateProgram(workspace));
    const image = message.attachments?.[0].image;
    expect(image?.canvas.elements.at(-1)?.width).toBe(310);
  });

  it("reports a canvas that is missing or cannot be drawn", () => {
    const { workspace, canvas } = setUp();
    expect(validateWorkspace(workspace)).toEqual([]);
    setBotCanvases(workspace, [
      {
        ...canvas,
        elements: canvas.elements.map((element) => ({ ...element, width: "unknown * 2" })),
      },
    ]);
    expect(validateWorkspace(workspace).some(({ message }) => message.includes("unknown"))).toBe(
      true,
    );
    setBotCanvases(workspace, []);
    expect(validateWorkspace(workspace).length).toBeGreaterThan(0);
  });

  it("names the command after the image, without taking another's name", () => {
    const { workspace, canvas } = setUp();
    expect(canvasCommand(workspace, canvas, "").fields).toMatchObject({ NAME: "rank-2" });
  });

  it("keeps the bot's images when a template is applied", () => {
    const { workspace, canvas } = setUp();
    const added = makeCanvas("welcome", "en");
    const template = (canvases: BotCanvas[]): BotTemplate => ({
      ...BOT_TEMPLATES[0],
      build: () => ({
        blocks: { languageVersion: 0, blocks: [] },
        disblock_canvases: canvases,
      }),
    });
    insertTemplate(workspace, template([added]), {}, "append");
    expect(botCanvases(workspace)).toEqual([canvas, added]);
    insertTemplate(workspace, template([]), {}, "replace");
    expect(botCanvases(workspace)).toEqual([canvas, added]);
  });

  it("opens the studio that was set last", () => {
    const opened: string[] = [];
    const closeFirst = hostCanvasStudio(() => opened.push("first"));
    const closeSecond = hostCanvasStudio(() => opened.push("second"));
    closeFirst();
    const { workspace, canvas, block } = setUp();
    const edit = block.inputList[0].fieldRow.find((field) => field instanceof Blockly.FieldImage);
    edit?.showEditor();
    closeSecond();
    edit?.showEditor();
    expect(opened).toEqual(["second"]);
    expect(botCanvases(workspace)).toEqual([canvas]);
  });
});
