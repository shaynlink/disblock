import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import schema from "../../../crates/program/fixtures/program_schema.json";
import { programCanvas, type ProgramCanvas } from "../canvas/canvas.ts";
import { readCanvases } from "../canvas/read.ts";
import type { CanvasUse, Expr, Program, Statement } from "../types.ts";
import { CANVASES_KEY } from "./botCanvases.ts";
import { registerBlocks } from "./blocks.ts";
import { openProgram, sameMeaning, type WorkspaceState } from "./fromProgram.ts";
import { generateProgram } from "./generate.ts";
import { type OptionLimit, optionTakes } from "./optionKinds.ts";
import { loadProgram } from "./slotFields.ts";
import { botTemplates } from "./templates.ts";

beforeAll(() => {
  registerBlocks();
});

function inWorkspace<T>(state: object, read: (workspace: Blockly.Workspace) => T): T {
  const workspace = new Blockly.Workspace();
  try {
    loadProgram(state, workspace);
    return read(workspace);
  } finally {
    workspace.dispose();
  }
}

/** The program some blocks make, ordered as the program itself, not as they are laid out. */
function programOf(state: object): Program {
  return inWorkspace(state, generateProgram);
}

function sortedParts(program: Program): string[] {
  return [...program.handlers, ...(program.subflows ?? [])]
    .map((part) => JSON.stringify(part))
    .sort();
}

const templates = botTemplates("en").map((template) => ({
  id: template.id,
  state: template.build(
    Object.fromEntries(template.fields.map((field) => [field.key, "123456789012345678"])),
  ),
}));

describe("programs opened as blocks", () => {
  it.each(templates)("draws the program of the template $id", ({ state }) => {
    const program = programOf(state);
    const opened = openProgram(program, null);
    expect(opened.incomplete).toEqual([]);
    expect(sortedParts(programOf(opened.workspace))).toEqual(sortedParts(program));
  });

  it.each(templates)("keeps the blocks of the template $id when nothing changed", ({ state }) => {
    const before = inWorkspace(state, (workspace) =>
      Blockly.serialization.workspaces.save(workspace),
    ) as WorkspaceState;
    const opened = openProgram(programOf(before), before);
    expect(opened.placed).toEqual([]);
    expect(
      inWorkspace(opened.workspace, (workspace) =>
        Blockly.serialization.workspaces.save(workspace),
      ),
    ).toEqual(before);
  });
});

describe("programs that send images", () => {
  const [before] = readCanvases([
    {
      id: "card",
      name: "Card",
      width: 800,
      height: 300,
      background: { type: "solid", color: "#112233" },
      args: [{ id: "arg1", name: "member", kind: "text", default: "", sample: "Ada" }],
      elements: [
        { id: "layer1", name: "Frame", locked: true, shape: { type: "rectangle", radius: 8 } },
      ],
    },
  ]);
  const programWith = (canvas: ProgramCanvas): Program => ({
    canvases: [canvas],
    handlers: [
      {
        trigger: { type: "member_join" },
        actions: [
          {
            type: "send_message",
            channel_id: "123456789012345678",
            content: "",
            attachments: [
              {
                filename: "card.webp",
                content: "",
                canvas: {
                  id: "card",
                  args: { member: { type: "text", value: "{user.name}" } },
                  in_embed: false,
                },
              },
            ],
          },
        ],
      },
    ],
  });

  it("draw the image and its values", () => {
    const program = programWith(programCanvas(before));
    const opened = openProgram(program, null);
    expect(opened.incomplete).toEqual([]);
    expect(sameMeaning(programOf(opened.workspace), program)).toBe(true);
  });

  it("keep what the editor knows of an image the program changed", () => {
    const published = { ...programCanvas(before), width: 640 };
    const opened = openProgram(programWith(published), { [CANVASES_KEY]: [before] });
    expect(opened.incomplete).toEqual([]);
    expect(opened.workspace[CANVASES_KEY]).toEqual([{ ...before, width: 640 }]);
  });

  it("keep the images the program does not send", () => {
    const other = { ...before, id: "draft", name: "Draft" };
    const opened = openProgram(programWith(programCanvas(before)), {
      [CANVASES_KEY]: [other, before],
    });
    expect(opened.workspace[CANVASES_KEY]).toEqual([other, before]);
  });
});

// Every trigger, action and value of the program, from its schema.

interface Schema {
  $ref?: string;
  type?: string | string[];
  const?: string;
  enum?: string[];
  oneOf?: Schema[];
  anyOf?: Schema[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
}

const definitions = schema.$defs as unknown as Record<string, Schema>;

const typeOf = (variant: Schema) => variant.properties?.type.const ?? "";

/** Small numbers in a known order: the same programs every time. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const TEXTS = [
  "Hello {user}!",
  "  two spaces  ",
  "line one\nline two",
  "5",
  "007",
  "1.50",
  "-3",
  "1e3",
  "true",
  "123456789012345678",
  "a, b, c",
  'quotes " and \\ slashes',
  "é 漢字 👍",
];
const NAMED_TEXTS: Readonly<Record<string, readonly string[]>> = {
  color: ["#1a2b3c", "#ffffff"],
  min_value: ["1", "-2.5"],
  max_value: ["10", "12.75"],
  min_length: ["1", "3"],
  max_length: ["20", "6000"],
  separator: [",", " ", "|", ";;"],
  file_types: ["image", ".pdf"],
  autocomplete: ["red", "dark blue"],
  emoji: ["👍", "wave:123456789012345678"],
  timezone: ["Europe/Paris", "UTC"],
  signature_header: ["X-Signature"],
  timestamp_header: ["X-Timestamp"],
};
const NUMBERS: Readonly<Record<string, readonly number[]>> = {
  seconds: [2, 60, 90, 120],
  status: [200, 404],
  auto_archive_minutes: [60, 1440, 4320, 10080],
};
/** The actions nothing can follow. */
const LAST_ACTIONS = new Set(["confirm", "stop", "return", "break", "continue", "throw"]);
/** What the editor writes as the server wants it: names, IDs and addresses. */
const PLAIN = /(^|_)(name|command|subcommand|group|option|var|key|prefix|id|code|parameters)$/;
const PLAIN_TEXTS = ["alpha", "beta_2", "gamma", "delta9"];

class Drawer {
  private readonly random: () => number;

  constructor(seed: number) {
    this.random = randomFrom(seed);
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length)];
  }

  private text(name: string): string {
    if (NAMED_TEXTS[name]) {
      return this.pick(NAMED_TEXTS[name]);
    }
    if (PLAIN.test(name)) {
      return this.pick(PLAIN_TEXTS);
    }
    return name.endsWith("url") ? "https://example.com/a?b=c" : this.pick(TEXTS);
  }

  private list(name: string): number {
    switch (name) {
      case "cases":
        return 1 + Math.floor(this.random() * 10);
      case "buttons":
        return 1 + Math.floor(this.random() * 5);
      case "contexts":
      case "integration_types":
        return 1 + Math.floor(this.random() * 3);
      default:
        return Math.floor(this.random() * 4);
    }
  }

  /** A value of the schema; deep ones stay short. */
  draw(node: Schema, name: string, depth: number): unknown {
    if (node.$ref) {
      const definition = node.$ref.replace("#/$defs/", "");
      if (definition === "Expr" && depth > 3) {
        return this.pick([
          { type: "text", value: this.pick(TEXTS) },
          { type: "number", value: Math.floor(this.random() * 2000) - 1000 },
          { type: "decimal", value: this.pick(["1.5", "1.50", "3", "0.00000001"]) },
          { type: "null" },
        ]);
      }
      if (definition === "Statement" && depth > 3) {
        return { type: "stop" };
      }
      return this.draw(definitions[definition], name, depth);
    }
    const variants = node.oneOf ?? node.anyOf;
    if (variants) {
      return this.draw(this.pick(variants), name, depth);
    }
    if (node.const !== undefined) {
      return node.const;
    }
    if (node.enum) {
      return this.pick(node.enum);
    }
    const types = [node.type ?? []].flat();
    if (types.includes("null") && (types.length === 1 || this.random() < 0.4)) {
      return null;
    }
    switch (types[0]) {
      case "string":
        return this.text(name);
      case "boolean":
        return this.random() < 0.5;
      case "integer":
        return this.pick(NUMBERS[name] ?? [2, 3, 4, 5]);
      case "array":
        return this.drawList(node, name, depth);
      default:
        return this.drawObject(node, depth);
    }
  }

  private drawList(node: Schema, name: string, depth: number): unknown[] {
    const drawn = Array.from({ length: this.list(name) }, () =>
      this.draw(node.items ?? {}, name, depth + 1),
    );
    const last = drawn.findIndex((entry) => LAST_ACTIONS.has((entry as { type: string }).type));
    // Lists of names hold each of them once.
    return typeof drawn[0] === "string"
      ? [...new Set(drawn)]
      : drawn.slice(0, last === -1 ? drawn.length : last + 1);
  }

  private drawObject(node: Schema, depth: number): Record<string, unknown> {
    if (!node.properties) {
      const values = node.additionalProperties;
      if (typeof values === "object" && values.$ref) {
        const names = PLAIN_TEXTS.slice(0, Math.floor(this.random() * 3));
        return Object.fromEntries(names.map((key) => [key, this.draw(values, key, depth + 1)]));
      }
      return this.random() < 0.5 ? {} : { fr: "bonjour", "es-ES": "hola" };
    }
    const entries = Object.entries(node.properties).map(([name, property]): [string, unknown] => [
      name,
      this.draw(property, name, name === "type" ? depth : depth + 1),
    ]);
    return allowed(Object.fromEntries(entries));
  }
}

/** Leaves out what the server refuses together. */
function allowed(part: Record<string, unknown>): Record<string, unknown> {
  if (part.type === "decimal") {
    return { ...part, value: "12.50" };
  }
  if (part.type === "text_replace_many" && (part.replacements as unknown[]).length === 0) {
    const [from, to] = PLAIN_TEXTS.map((value) => ({ type: "text", value }));
    return { ...part, replacements: [{ from, to }] };
  }
  if (part.json_body) {
    return { ...part, body: "" };
  }
  if (part.type === "user_command" || part.type === "message_command") {
    return { ...part, description_localizations: {} };
  }
  if ("group" in part) {
    return { ...part, group: part.group ?? "admin" };
  }
  if (part.type === "action_timeout") {
    return { ...part, seconds: 10 };
  }
  if (part.type === "schedule_task") {
    return { ...part, result_scope: "guild" };
  }
  if (part.type === "debounce" && part.scope === "local") {
    return { ...part, scope: "guild" };
  }
  if (part.clear_channel) {
    return { ...part, channel_id: null };
  }
  if ("clear_channel" in part && !("enabled" in part)) {
    return { ...part, channel_id: "alpha" };
  }
  if ("autocomplete" in part) {
    const kind = part.kind as Parameters<typeof optionTakes>[0];
    return Object.fromEntries(
      Object.entries(part).map(([name, value]) => {
        const field = name.toUpperCase() as OptionLimit;
        const limits = /^(min|max)_|autocomplete|_types$/.test(name);
        return [name, limits && !optionTakes(kind, field) ? null : value];
      }),
    );
  }
  return part;
}

const SEEDS = Array.from({ length: 12 }, (_, index) => index + 1);

/** The images the messages of a program send, with the values they are given. */
function canvasesOf(handlers: Program["handlers"]): ProgramCanvas[] {
  const args = new Map<string, Set<string>>();
  const collect = (part: unknown): void => {
    if (typeof part !== "object" || part === null) {
      return;
    }
    if ("canvas" in part && part.canvas) {
      const use = part.canvas as CanvasUse;
      const names = args.get(use.id) ?? new Set();
      Object.keys(use.args).forEach((name) => names.add(name));
      args.set(use.id, names);
    }
    Object.values(part).forEach(collect);
  };
  collect(handlers);
  return [...args].map(([id, names]) => ({
    id,
    name: `Image ${id}`,
    width: 800,
    height: 300,
    background: null,
    args: [...names].map((name) => ({ name, kind: "text", default: "" })),
    elements: [],
  }));
}

function expectSameProgram({ handlers }: Program): void {
  const canvases = canvasesOf(handlers);
  const program: Program = canvases.length > 0 ? { handlers, canvases } : { handlers };
  const { incomplete, workspace } = openProgram(program, null);
  const made = programOf(workspace);
  if (incomplete.length > 0) {
    expect(made).toEqual(program);
  }
  expect(incomplete).toEqual([]);
  expect(made.handlers).toHaveLength(program.handlers.length);
}

function variantsOf(name: string): [string, Schema][] {
  return (definitions[name].oneOf ?? []).map((variant) => [typeOf(variant), variant]);
}

const JOIN = { type: "member_join" } as const;

describe("every part of a program has its blocks", () => {
  it.each(variantsOf("Trigger"))("trigger %s", (_type, variant) => {
    for (const seed of SEEDS) {
      const trigger = new Drawer(seed).draw(variant, "trigger", 0);
      expectSameProgram({ handlers: [{ trigger, actions: [] }] } as unknown as Program);
    }
  });

  it.each(variantsOf("Statement"))("action %s", (_type, variant) => {
    for (const seed of SEEDS) {
      const action = new Drawer(seed).draw(variant, "action", 0) as Statement;
      expectSameProgram({ handlers: [{ trigger: JOIN, actions: [action] }] });
    }
  });

  it.each(variantsOf("Expr"))("value %s", (_type, variant) => {
    for (const seed of SEEDS) {
      const value = new Drawer(seed).draw(variant, "value", 1) as Expr;
      expectSameProgram({
        handlers: [
          {
            trigger: JOIN,
            actions: [
              { type: "set_variable", scope: "local", name: "a", value },
              { type: "if", condition: value, then: [{ type: "return", value }], else: [] },
              { type: "wait_until", timestamp: value },
              { type: "throw", message: value },
            ],
          },
        ],
      });
    }
  });

  it("subflows, with their parameters", () => {
    expectSameProgram({
      handlers: [
        {
          trigger: JOIN,
          actions: [
            {
              type: "call_subflow",
              name: "greet",
              arguments: [
                { type: "text", value: "5" },
                { type: "text", value: "" },
                { type: "number", value: 5 },
              ],
            },
          ],
        },
      ],
      subflows: [
        { name: "greet", parameters: ["who", "why", "when"], actions: [{ type: "stop" }] },
        { name: "nothing", actions: [] },
      ],
    });
  });
});

describe("a program changed outside the editor", () => {
  type BlockState = Blockly.serialization.blocks.State;
  const stacked = (...blocks: BlockState[]): BlockState =>
    blocks.reduceRight((next, block) => ({ ...block, next: { block: next } }));
  const comment = (text: string) => ({ type: "editor_comment", fields: { TEXT: text } });
  const reply = (content: string) => ({ type: "reply", fields: { CONTENT: content } });
  const command = (name: string, y: number, actions: BlockState) => ({
    type: "slash_command",
    id: name,
    x: 300,
    y,
    fields: { NAME: name, DESCRIPTION: `The ${name} command` },
    inputs: { ACTIONS: { block: actions } },
  });
  const before: WorkspaceState = {
    blocks: {
      languageVersion: 0,
      blocks: [
        command(
          "ping",
          100,
          stacked(
            comment("Says hello"),
            reply("Pong!"),
            {
              type: "editor_region",
              fields: { NAME: "Thanks" },
              inputs: {
                ACTIONS: {
                  block: stacked(comment("A thumb"), { type: "react", fields: { EMOJI: "👍" } }),
                },
              },
            },
            {
              type: "logic_if_only",
              icons: { comment: { text: "Only sometimes", pinned: false, height: 80, width: 160 } },
              inputs: {
                CONDITION: { block: { type: "logic_boolean", fields: { VALUE: "true" } } },
                THEN: {
                  block: stacked(comment("Slow down"), {
                    type: "flow_wait",
                    fields: { SECONDS: 5 },
                  }),
                },
              },
            },
          ),
        ),
        command("old", 600, reply("Bye")),
        command("same", 900, stacked(comment("Untouched"), reply("Same"))),
        { ...reply("Not attached"), id: "orphan", x: 900, y: 50 },
        { ...command("off", 1200, reply("Off")), disabledReasons: ["MANUALLY_DISABLED"] },
      ],
    },
  };
  const program = () => {
    const made = programOf(before);
    const [ping, , same] = made.handlers;
    return { ping, same };
  };
  const tops = (state: WorkspaceState) => state.blocks?.blocks ?? [];
  const texts = (state: object) =>
    [...JSON.stringify(state).matchAll(/"TEXT":"([^"]+)"/g)].map((match) => match[1]);

  it("keeps the comments, the regions and the place of what stays", () => {
    const { ping, same } = program();
    const [hello, thumb, sometimes] = ping.actions;
    const added: Statement = { type: "debug_log", message: "pinged" };
    const opened = openProgram(
      {
        handlers: [
          same,
          {
            ...ping,
            actions: [
              { ...hello, content: "Pong again!" } as Statement,
              thumb,
              added,
              { ...sometimes, then: [{ type: "wait", seconds: 9 }] } as Statement,
            ],
          },
        ],
      },
      before,
    );
    expect(opened.incomplete).toEqual([]);
    expect(opened.placed).toEqual(["ping"]);
    expect(
      tops(opened.workspace)
        .map(({ id }) => id ?? "")
        .sort((left, right) => left.localeCompare(right)),
    ).toEqual(["off", "orphan", "ping", "same"]);
    const changed = tops(opened.workspace).find(({ id }) => id === "ping");
    expect(changed).toMatchObject({ x: 300, y: 100 });
    expect(texts(changed ?? {})).toEqual(["Says hello", "A thumb", "Slow down"]);
    expect(JSON.stringify(changed)).toContain("Only sometimes");
    expect(JSON.stringify(changed)).toContain("Pong again!");
    const region = changed?.inputs?.ACTIONS.block?.next?.block?.next?.block;
    expect(region).toMatchObject({ type: "editor_region", fields: { NAME: "Thanks" } });
    expect(region?.next?.block?.type).toBe("flow_debug_log");
    expect(texts(tops(opened.workspace).find(({ id }) => id === "same") ?? {})).toEqual([
      "Untouched",
    ]);
  });

  it("puts what is new below, and takes away what is gone", () => {
    const { ping, same } = program();
    const added = { ...same, trigger: { ...same.trigger, name: "new" } } as typeof same;
    const { workspace, placed } = openProgram({ handlers: [ping, same, added] }, before);
    const ids = tops(workspace).map(({ id }) => id);
    expect(ids).not.toContain("old");
    expect(ids).toEqual(expect.arrayContaining(["ping", "same", "orphan", "off"]));
    expect(placed).toHaveLength(1);
    const place = tops(workspace).find(({ id }) => id === placed[0]);
    expect(place?.x).toBe(300);
    expect(place?.y).toBeGreaterThan(1200);
  });

  it("names what blocks cannot say", () => {
    const { ping } = program();
    const { incomplete } = openProgram(
      { handlers: [{ ...ping, actions: [{ type: "stop" }, ...ping.actions] }] },
      before,
    );
    expect(incomplete).toEqual(["/ping"]);
  });

  it("does not set aside a translation into the main language", () => {
    const { ping } = program();
    const translated = {
      ...ping,
      trigger: { ...ping.trigger, name_localizations: { fr: "coucou" } },
    } as typeof ping;
    const opened = openProgram(
      { handlers: [translated] },
      { ...before, disblock_languages: { main: "fr", targets: ["de"] } },
    );
    expect(opened.incomplete).toEqual([]);
    expect(opened.workspace.disblock_languages).toEqual({ main: null, targets: ["de"] });
  });
});

describe("what a program means", () => {
  it("does not depend on what is left out", () => {
    expect(sameMeaning({ a: null, b: [], c: "", d: false, e: {} }, {})).toBe(true);
    expect(sameMeaning({ separator: " " }, { separator: "" })).toBe(false);
    expect(
      sameMeaning(
        { type: "update_thread", thread_id: "1", archived: false },
        { type: "update_thread", thread_id: "1" },
      ),
    ).toBe(false);
  });
});
