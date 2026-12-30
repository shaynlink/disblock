import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Handler, Program, Trigger } from "../types.ts";
import { serverTriggerLabel } from "./activity.ts";
import { registerBlocks } from "./blocks.ts";
import { fieldHint } from "./fieldHints.ts";
import { openProgram } from "./fromProgram.ts";
import { generateProgram } from "./generate.ts";
import { loadProgram } from "./slotFields.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks("en");
});

const CHANNEL = "222222222222222222";
const VOICE = ["voice_join", "voice_leave", "voice_move"] as const;

const on = (trigger: Trigger): Handler => ({
  trigger,
  actions: [
    {
      type: "send_message",
      channel_id: CHANNEL,
      content: "{user} is in {channel}, from {voice.previous_channel}",
      embeds: [],
    },
  ],
});

function opened(...handlers: Handler[]): Blockly.Workspace {
  const { workspace: state, incomplete } = openProgram({ version: 2, handlers } as Program, null);
  expect(incomplete).toEqual([]);
  const workspace = new Blockly.Workspace();
  loadProgram(state, workspace);
  return workspace;
}

describe("voice triggers", () => {
  it.each(VOICE)("%s waits for one channel or any", (type) => {
    const workspace = opened(on({ type, channel_id: CHANNEL }), on({ type }));
    expect(generateProgram(workspace).handlers.map((handler) => handler.trigger)).toEqual([
      { type, channel_id: CHANNEL },
      { type },
    ]);
  });

  it.each(VOICE)("%s says that an empty channel means any", (type) => {
    expect(fieldHint(type, "field_discord_resource", "CHANNEL_ID", "en")).toBe("any");
    expect(fieldHint("send_message", "field_discord_resource", "CHANNEL_ID", "en")).toBe("choose…");
  });

  it("are named as the server names them in the activity", () => {
    expect(serverTriggerLabel({ type: "voice_join" })).toBe("voice join");
    expect(serverTriggerLabel({ type: "voice_move", channel_id: CHANNEL })).toBe(
      `voice move ${CHANNEL}`,
    );
  });

  it.each(VOICE)("%s refuses a channel name", (type) => {
    const issues = validateWorkspace(opened(on({ type, channel_id: "general" })));
    expect(issues.map((issue) => issue.message)).toContain(
      '"general" is not a valid Discord channel ID (17–20 digits).',
    );
  });

  it("knows when the previous channel is there", () => {
    const messages = (type: (typeof VOICE)[number]) =>
      validateWorkspace(opened(on({ type })))
        .filter((issue) => issue.message.includes("voice.previous_channel"))
        .map((issue) => issue.severity);
    expect(messages("voice_move")).toEqual([]);
    expect(messages("voice_leave")).not.toEqual([]);
  });
});
