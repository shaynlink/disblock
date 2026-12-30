import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { Handler, Program, Statement, Trigger } from "../types.ts";
import { registerBlocks } from "./blocks.ts";
import { openProgram } from "./fromProgram.ts";
import { generateProgramWithMap } from "./generate.ts";
import { programRequiredPermissions } from "./programDiff.ts";
import { simulateHandler } from "./simulate.ts";
import { loadProgram } from "./slotFields.ts";
import { validateWorkspace } from "./validate.ts";

beforeAll(() => {
  registerBlocks("en");
});

const LOBBY = "222222222222222222";
const CATEGORY = "333333333333333333";

const create = (options: { category_id?: string; user_limit?: number } = {}): Statement => ({
  type: "create_temporary_voice",
  name: "Room of {user.name}",
  ...options,
});

function opened(trigger: Trigger, ...actions: Statement[]): Blockly.Workspace {
  const handlers: Handler[] = [{ trigger, actions }];
  const { workspace: state, incomplete } = openProgram({ version: 2, handlers } as Program, null);
  expect(incomplete).toEqual([]);
  const workspace = new Blockly.Workspace();
  loadProgram(state, workspace);
  return workspace;
}

const errors = (workspace: Blockly.Workspace) =>
  validateWorkspace(workspace)
    .filter((issue) => issue.severity === "error")
    .map((issue) => issue.message);

describe("temporary voice channels", () => {
  it.each([create(), create({ category_id: CATEGORY, user_limit: 4 })])(
    "keeps %o through the blocks",
    (action) => {
      const workspace = opened({ type: "voice_join", channel_id: LOBBY }, action);
      expect(generateProgramWithMap(workspace).program.handlers[0]!.actions).toEqual([action]);
      expect(validateWorkspace(workspace)).toEqual([]);
    },
  );

  it.each(["voice_move", "voice_leave", "member_join"] as const)("is refused under %s", (type) => {
    expect(errors(opened({ type } as Trigger, create()))).toContain(
      'Create temporary voice channel only works under "when a member joins voice channel".',
    );
  });

  it("needs to manage channels and move members", () => {
    const workspace = opened({ type: "voice_join", channel_id: LOBBY }, create());
    const { program } = generateProgramWithMap(workspace);
    expect(programRequiredPermissions(program).extra).toEqual([
      "MANAGE_CHANNELS",
      "CONNECT",
      "MOVE_MEMBERS",
    ]);
  });

  it("asks for the channel to join", () => {
    const issues = validateWorkspace(opened({ type: "voice_join" }, create()));
    expect(issues.map((issue) => issue.severity)).toEqual(["warning"]);
    expect(issues[0]!.message).toContain("Choose a channel in the trigger");
  });

  it("gives the new channel to the blocks that follow", () => {
    const workspace = opened({ type: "voice_join", channel_id: LOBBY }, create(), {
      type: "send_message",
      channel_id: "{created.channel.id}",
      content: "Welcome in {created.channel}",
      embeds: [],
    });
    expect(validateWorkspace(workspace)).toEqual([]);
    const { program, map } = generateProgramWithMap(workspace);
    const run = simulateHandler(
      program,
      0,
      {
        userName: "ada",
        userId: "42",
        channelId: LOBBY,
        channelName: "Lobby",
        options: {},
        roleIds: [],
        variables: {},
      },
      map,
    );
    expect(run.error).toBeNull();
    expect(run.actions[0]!.summary).toContain("moved ada in it");
    expect(run.messages.map((message) => message.content)).toEqual(["Welcome in #Room of ada"]);
  });
});
