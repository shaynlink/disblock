import * as Blockly from "blockly";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";
import type { ProgramCheck } from "../api.ts";
import { registerBlocks } from "../blocks/blocks.ts";
import { openProgram } from "../blocks/fromProgram.ts";
import { generateProgram } from "../blocks/generate.ts";
import { loadProgram } from "../blocks/slotFields.ts";
import type { Handler, Program } from "../types.ts";
import { type EditorHost, editorTools } from "./editorTools.ts";

beforeAll(() => {
  registerBlocks();
});

function command(name: string, content: string): Handler {
  return {
    trigger: { type: "slash_command", name, description: `The ${name} command`, options: [] },
    actions: [{ type: "reply", content, ephemeral: false }],
  };
}

const PROGRAM: Program = { handlers: [command("ping", "Pong"), command("hi", "Hello {user}")] };

function open(program = PROGRAM, overrides: Partial<EditorHost> = {}) {
  const workspace = new Blockly.Workspace();
  const load = (state: object) => loadProgram(state, workspace, { recordUndo: true });
  load(openProgram(program, {}).workspace);
  workspace.clearUndo();
  const host = {
    bot: () => ({ name: "Demo", plan: "free" as const }),
    workspace: () => workspace,
    unsaved: () => false,
    issues: () => [],
    apply: vi.fn((opened: ReturnType<typeof openProgram>) => load(opened.workspace)),
    show: vi.fn(),
    check: vi.fn(async (checked: Program): Promise<ProgramCheck> => ({ program: checked })),
    format: vi.fn(async () => ({ overview: "" })),
    ...overrides,
  };
  const tools = editorTools(host);
  const call = async (name: string, input: Record<string, unknown> = {}) => {
    const tool = tools.find((item) => item.name === name);
    if (!tool) {
      throw new Error(`no tool ${name}`);
    }
    return (await tool.execute(input, undefined)) as Record<string, unknown>;
  };
  return { workspace, host, tools, call };
}

describe("the tools the editor offers to the browser's assistant", () => {
  it("fit what assistants take, and none saves", () => {
    const { tools } = open();
    expect(new Set(tools.map((tool) => tool.name)).size).toBe(tools.length);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z_]{1,30}$/);
      expect(tool.description.length).toBeLessThanOrEqual(500);
    }
    expect(tools.filter((tool) => tool.effect === "modifies").map((tool) => tool.name)).toEqual([
      "change_program",
    ]);
  });

  it("read the blocks on screen", async () => {
    const { call } = open();
    const seen = await call("read_bot_editor");
    expect(seen).toMatchObject({
      bot: "Demo",
      handlers: [
        { index: 0, actions: ["reply"] },
        { index: 1, actions: ["reply"] },
      ],
    });
    const some = await call("read_program", { handlers: [1] });
    expect(some).toEqual({ handlers: [{ index: 1, ...PROGRAM.handlers[1] }], subflows: [] });
    await expect(call("read_program", { handlers: [7] })).rejects.toThrow("has 2, counted from 0");
  });

  it("change the blocks once the server accepts them, in one step to undo", async () => {
    const { call, host, workspace } = open();
    const result = await call("change_program", {
      changes: [
        { action: "replace_handler", index: 0, handler: command("ping", "Pong!") },
        { action: "add_handler", handler: command("bye", "See you") },
      ],
    });
    expect(result).toMatchObject({ saved: false, issues: [] });
    expect(result.changed).toHaveLength(2);
    expect(result.handlers).toMatchObject([{ index: 0 }, { index: 1 }, { index: 2 }]);
    expect(generateProgram(workspace).handlers).toEqual([
      command("ping", "Pong!"),
      command("hi", "Hello {user}"),
      command("bye", "See you"),
    ]);
    expect(host.show).toHaveBeenCalledOnce();

    // Blockly sends its events late, and undo works on what it was told.
    await new Promise((resolve) => setTimeout(resolve, 10));
    workspace.undo(false);
    expect(generateProgram(workspace).handlers).toEqual(PROGRAM.handlers);
  });

  it("keep the blocks the user left aside", async () => {
    const { call, workspace } = open();
    const aside = workspace.newBlock("reply");
    aside.moveBy(900, 900);
    await call("change_program", { changes: [{ action: "remove_handler", index: 0 }] });
    expect(generateProgram(workspace).handlers).toEqual([PROGRAM.handlers[1]]);
    expect(workspace.getBlockById(aside.id)).not.toBeNull();
  });

  it("change nothing when the server refuses the program", async () => {
    const { call, host } = open(PROGRAM, {
      check: async () => ({
        error: {
          code: "invalid_program",
          message: "the name is not valid",
          location: { handler: 2 },
        },
      }),
    });
    await expect(
      call("change_program", { changes: [{ action: "add_handler", handler: command("X", "x") }] }),
    ).rejects.toThrow('would be refused: the name is not valid (at {"handler":2})');
    expect(host.apply).not.toHaveBeenCalled();
  });

  it("change nothing when the user edited the blocks meanwhile", async () => {
    const opened = open(PROGRAM, {
      check: async (program) => {
        opened.workspace.getTopBlocks(true)[0].dispose(false);
        return { program };
      },
    });
    await expect(
      opened.call("change_program", { changes: [{ action: "remove_handler", index: 1 }] }),
    ).rejects.toThrow("the user edited the blocks in the meantime");
    expect(opened.host.apply).not.toHaveBeenCalled();
  });

  it("simulate a handler as a member would run it", async () => {
    const { call } = open();
    const result = await call("simulate_handler", { handler: 1, user_name: "sam" });
    expect(result.error).toBeNull();
    expect(result.messages).toMatchObject([{ kind: "reply", content: "Hello @sam" }]);
    await expect(call("simulate_handler", { handler: 1, options: { a: {} } })).rejects.toThrow(
      '"options.a" must be a text',
    );
  });

  it("show a handler to the user", async () => {
    const show = vi.fn((_blockId: string) => {});
    const { call, workspace } = open(PROGRAM, { show });
    await call("show_handler", { handler: 1 });
    expect(workspace.getBlockById(show.mock.calls[0][0])?.type).toBe("slash_command");
  });
});
