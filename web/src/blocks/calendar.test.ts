import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Program, Trigger } from "../types.ts";
import { findHandlerIndexByTriggerLabel } from "./activity.ts";
import { registerBlocks } from "./blocks.ts";
import { calendarLabel } from "./calendar.ts";
import { generateProgram } from "./generate.ts";
import { loadProgram } from "./slotFields.ts";

beforeAll(() => {
  registerBlocks();
});

function calendarBlock(fields: object): Blockly.Block {
  const workspace = new Blockly.Workspace();
  loadProgram(
    { blocks: { languageVersion: 0, blocks: [{ type: "calendar", fields }] } },
    workspace,
  );
  return workspace.getBlocksByType("calendar")[0];
}

const at = { hour: 9, minute: 5, timezone: "Europe/Paris" };

describe("the calendar trigger", () => {
  it("sends the days of its repetition only", () => {
    const repeat = (fields: object) => {
      const [handler] = generateProgram(calendarBlock(fields).workspace).handlers;
      return handler.trigger;
    };
    expect(repeat({ HOUR: 9, MINUTE: 5, FRIDAY: true })).toEqual({
      type: "calendar",
      ...at,
      repeat: { type: "daily" },
    });
    expect(repeat({ HOUR: 9, MINUTE: 5, REPEAT: "weekly", FRIDAY: true })).toMatchObject({
      repeat: { type: "weekly", days: ["monday", "friday"] },
    });
    expect(repeat({ REPEAT: "monthly", DAY: 31 })).toMatchObject({
      repeat: { type: "monthly", day: 31 },
    });
  });

  it("shows the days of its repetition only", () => {
    const shown = (block: Blockly.Block) =>
      ["MONDAY", "DAY"].filter((name) => block.getField(name)?.getParentInput().isVisible());
    const block = calendarBlock({});
    expect(shown(block)).toEqual([]);
    block.setFieldValue("weekly", "REPEAT");
    expect(shown(block)).toEqual(["MONDAY"]);
    block.setFieldValue("monthly", "REPEAT");
    expect(shown(block)).toEqual(["DAY"]);
    expect(shown(calendarBlock({ REPEAT: "weekly" }))).toEqual(["MONDAY"]);
  });

  it("has the name the server records, which leads back to the trigger", () => {
    const triggers: Extract<Trigger, { type: "calendar" }>[] = [
      { type: "calendar", ...at, repeat: { type: "daily" } },
      { type: "calendar", ...at, repeat: { type: "weekly", days: ["friday", "monday"] } },
      { type: "calendar", ...at, repeat: { type: "monthly", day: 31 } },
    ];
    const labels = triggers.map(calendarLabel);
    expect(labels).toEqual([
      "every day at 09:05 (Europe/Paris)",
      "every Mon, Fri at 09:05 (Europe/Paris)",
      "every month on day 31 at 09:05 (Europe/Paris)",
    ]);
    const program: Program = { handlers: triggers.map((trigger) => ({ trigger, actions: [] })) };
    expect(labels.map((label) => findHandlerIndexByTriggerLabel(program, label))).toEqual([
      0, 1, 2,
    ]);
  });
});
