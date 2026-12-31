import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import type { ComponentRow, Program, Statement } from "../types.ts";
import { registerBlocks } from "./blocks.ts";
import { openProgram } from "./fromProgram.ts";
import { generateProgramWithMap, resolveErrorBlockId } from "./generate.ts";
import { getPreviewMessages } from "./preview.ts";
import { simulateHandler } from "./simulate.ts";
import { loadProgram } from "./slotFields.ts";
import { validateWorkspace } from "./validate.ts";
import { LAYOUT_WATERMARK } from "./watermark.ts";

beforeAll(() => {
  registerBlocks();
});

type State = Blockly.serialization.blocks.State;

/** Blocks stacked one below the other. */
function stackOf(...[first, ...rest]: State[]): { block: State } {
  return {
    block: rest.length > 0 ? { ...first!, next: stackOf(...rest) } : first!,
  };
}

const text = (id: string, content: string): State => ({
  type: "layout_text",
  id,
  fields: { CONTENT: content },
});
const image = (id: string, url: string): State => ({
  type: "layout_image",
  id,
  fields: { URL: url, DESCRIPTION: "", SPOILER: false },
});
const button = (id: string, customId: string): State => ({
  type: "component_button",
  id,
  fields: { LABEL: "OK", STYLE: "primary", ID: customId, EMOJI: "", DISABLED: false },
});
const container = (id: string, ...components: State[]): State => ({
  type: "layout_container",
  id,
  fields: { COLOR: "#5865F2", SPOILER: false },
  ...(components.length > 0 ? { inputs: { COMPONENTS: stackOf(...components) } } : {}),
});

/** `/rules` answering with these components, and more slots if any. */
function command(components: State[], slots: object = {}, content = ""): object {
  return {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: "slash_command",
          id: "command",
          fields: { NAME: "rules", DESCRIPTION: "Rules" },
          inputs: {
            ACTIONS: {
              block: {
                type: "reply_rich",
                id: "reply",
                fields: { CONTENT: content, EPHEMERAL: false },
                inputs: { COMPONENTS: stackOf(...components), ...slots },
              },
            },
          },
        },
      ],
    },
  };
}

function read<T>(state: object, from: (workspace: Blockly.Workspace) => T): T {
  const workspace = new Blockly.Workspace();
  try {
    loadProgram(state, workspace);
    return from(workspace);
  } finally {
    workspace.dispose();
  }
}

const RULES = command([
  container(
    "box",
    text("title", "# Rules"),
    { type: "layout_separator", id: "line", fields: { LINE: false, SPACE: "large" } },
    {
      type: "layout_section",
      id: "section",
      fields: { CONTENT: "Hello {user.name}" },
      inputs: { ACCESSORY: { block: image("avatar", "{user.avatar}") } },
    },
    button("ok", "ok"),
  ),
  {
    type: "layout_gallery",
    id: "gallery",
    inputs: {
      IMAGES: stackOf(image("a", "https://disblock.org/a.png"), image("b", "{option.picture}")),
    },
  },
]);

const RULES_COMPONENTS: ComponentRow[] = [
  {
    type: "container",
    color: "#5865F2",
    spoiler: false,
    components: [
      { type: "text", content: "# Rules" },
      { type: "separator", line: false, large: true },
      {
        type: "section",
        content: "Hello {user.name}",
        accessory: { type: "image", image: { url: "{user.avatar}", spoiler: false } },
      },
      {
        type: "buttons",
        buttons: [{ type: "action", id: "ok", label: "OK", style: "primary", disabled: false }],
      },
    ],
  },
  {
    type: "gallery",
    images: [
      { url: "https://disblock.org/a.png", spoiler: false },
      { url: "{option.picture}", spoiler: false },
    ],
  },
];

function componentsOf(program: Program): ComponentRow[] | undefined {
  return (program.handlers[0]!.actions[0] as Extract<Statement, { type: "reply" }>).components;
}

/** The errors of a workspace, by the block they are on. */
function errorsOf(state: object): [string | undefined, string][] {
  return read(state, (workspace) =>
    validateWorkspace(workspace)
      .filter(({ severity }) => severity === "error")
      .map(({ blockId, message }) => [blockId, message]),
  );
}

describe("layout blocks", () => {
  it("make a layout, and come back as the same blocks", () => {
    const { program } = read(RULES, generateProgramWithMap);
    expect(componentsOf(program)).toEqual(RULES_COMPONENTS);
    const opened = openProgram(program, null);
    expect(opened.incomplete).toEqual([]);
    expect(componentsOf(read(opened.workspace, generateProgramWithMap).program)).toEqual(
      RULES_COMPONENTS,
    );
    expect(errorsOf(RULES)).toEqual([]);
  });

  it("lead an error of the server to the block it is about", () => {
    const { map } = read(RULES, generateProgramWithMap);
    const at = (component: object) =>
      resolveErrorBlockId(map, {
        handler: 0,
        steps: [{ index: 0 }],
        component: component as { row: number },
      });
    expect(at({ row: 0 })).toBe("box");
    expect(at({ row: 0, child: 1 })).toBe("line");
    expect(at({ row: 0, child: 2, button: 0 })).toBe("avatar");
    expect(at({ row: 0, child: 3, button: 0 })).toBe("ok");
    expect(at({ row: 1, option: 1 })).toBe("b");
  });

  it("refuse an embed or a poll in the same message", () => {
    const embed = { EMBEDS: { block: { type: "embed", fields: { TITLE: "Rules" } } } };
    expect(errorsOf(command([button("ok", "ok"), text("title", "Rules")], embed))).toEqual([
      ["title", expect.stringContaining("cannot be in the same message as an embed or a poll")],
    ]);
    const poll = {
      POLL: {
        block: {
          type: "message_poll",
          fields: { QUESTION: "Which?", DURATION: 1 },
          inputs: { ANSWERS: { block: { type: "poll_answer", fields: { TEXT: "A" } } } },
        },
      },
    };
    expect(errorsOf(command([text("title", "Rules")], poll))).toHaveLength(1);
  });

  it("are checked against the limits of Discord", () => {
    const separators = (count: number): State[] =>
      Array.from({ length: count }, () => ({ type: "layout_separator" }));
    expect(errorsOf(command(separators(40)))).toEqual([]);
    expect(errorsOf(command(separators(40), {}, "Hi"))).toEqual([
      [expect.any(String), expect.stringContaining("(41/40)")],
    ]);
    expect(
      errorsOf(command([text("a", "a".repeat(2000)), text("b", "b".repeat(2000))], {}, "Hi")),
    ).toEqual([["a", expect.stringContaining("(4002/4000)")]]);
    expect(errorsOf(command([container("empty")]))).toEqual([
      ["empty", "A container needs at least one component."],
    ]);
    expect(errorsOf(command([container("out", container("in", text("t", "Hi")))]))).toEqual([
      ["in", "A container cannot hold another container."],
    ]);
    expect(
      errorsOf(
        command([
          {
            type: "layout_gallery",
            id: "gallery",
            inputs: { IMAGES: stackOf(image("bad", "a.png"), image("none", "")) },
          },
        ]),
      ),
    ).toEqual([
      [
        "bad",
        "Choose an image of your Cloud, or type an address starting with http:// or https://.",
      ],
      [
        "none",
        "Choose an image of your Cloud, or type an address starting with http:// or https://.",
      ],
    ]);
  });

  it("count the images of the Cloud as files, in a changed message too", () => {
    const changing = (images: number): object => ({
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: "button_click",
            fields: { ID: "next" },
            inputs: {
              ACTIONS: {
                block: {
                  type: "update_message",
                  id: "update",
                  fields: { CONTENT: "Next page" },
                  inputs: {
                    COMPONENTS: stackOf(
                      ...["first", "second"].map((id, gallery) => ({
                        type: "layout_gallery",
                        id,
                        inputs: {
                          IMAGES: stackOf(
                            ...Array.from({ length: gallery ? images - 6 : 6 }, (_, index) =>
                              image(
                                `${id}_${index}`,
                                `media:00000000-0000-4000-8000-00000000000${(gallery * 6 + index).toString(16)}`,
                              ),
                            ),
                          ),
                        },
                      })),
                    ),
                  },
                },
              },
            },
          },
        ],
      },
    });
    expect(errorsOf(changing(10))).toEqual([]);
    expect(errorsOf(changing(11))).toEqual([
      ["update", "A message can have at most 10 files, the images of your Cloud included."],
    ]);
  });

  it("leave a plain message to its five rows", () => {
    const rows = Array.from({ length: 6 }, (_, index) => [
      { type: "component_new_row" },
      button(`button_${index}`, `button_${index}`),
    ]).flat();
    expect(errorsOf(command(rows, {}, "Hi"))).toEqual([
      ["button_5", expect.stringContaining("at most 5 component rows")],
    ]);
    expect(errorsOf(command([...rows, text("title", "Rules")], {}, "Hi"))).toEqual([]);
  });

  it("show in the preview and the simulator as Discord gets them", () => {
    const { program } = read(RULES, generateProgramWithMap);
    const mark = { type: "text", content: LAYOUT_WATERMARK };
    expect(getPreviewMessages(program, null, { iconUrl: null })[0]?.components).toEqual([
      ...RULES_COMPONENTS,
      mark,
    ]);

    const input = {
      userName: "ada",
      userId: "1",
      channelId: "2",
      channelName: "general",
      roleIds: [],
      options: { picture: "" },
      variables: {},
    };
    const { messages } = simulateHandler(program, 0, { ...input, watermark: { iconUrl: null } });
    const [box, gallery, last] = messages[0]!.components!;
    expect(box).toMatchObject({ components: [{}, {}, { content: "Hello ada" }, {}] });
    expect(gallery).toEqual({
      type: "gallery",
      images: [{ url: "https://disblock.org/a.png", spoiler: false }],
    });
    expect(last).toEqual(mark);

    const broken = simulateHandler(program, 0, { ...input, options: { picture: "a cat" } });
    expect(broken.error).toContain('"a cat" is not the address of an image');
    expect(broken.messages).toEqual([]);
  });
});
