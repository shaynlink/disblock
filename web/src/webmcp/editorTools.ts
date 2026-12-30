/**
 * What an assistant in the browser can do with the open editor. It reads the blocks as they are on
 * screen, changes them under the eyes of the user, and simulates them. It never saves: putting a
 * program online stays the user's click.
 */
import * as Blockly from "blockly";
import type { Plan, ProgramCheck, ProgramFormat, ProgramIssue } from "../api.ts";
import { type OpenedProgram, openProgram, sameMeaning } from "../blocks/fromProgram.ts";
import { GenerateError, type ProgramMap, generateProgramWithMap } from "../blocks/generate.ts";
import { formatTriggerLabel } from "../blocks/programDiff.ts";
import { type SimulationInput, simulateHandler } from "../blocks/simulate.ts";
import type { EditorIssue } from "../blocks/validate.ts";
import { planWatermark } from "../blocks/watermark.ts";
import { blockLocale } from "../blocks/wording.ts";
import type { CommandPermission, Program } from "../types.ts";
import type { PageTool } from "./pageTools.ts";
import { applyChanges, CHANGE_ACTIONS, readChanges } from "./programChanges.ts";

/** The open editor, as the tools see it. */
export interface EditorHost {
  bot: () => { name: string; plan: Plan | null };
  /** `null` while the editor is closing. */
  workspace: () => Blockly.Workspace | null;
  /** The blocks differ from what the bot runs. */
  unsaved: () => boolean;
  issues: () => EditorIssue[];
  /**
   * Replaces the blocks in one step of the undo history, and says so to the user. Throws when the
   * editor cannot take them now.
   */
  apply: (opened: OpenedProgram, labels: string[]) => void;
  /** Selects a block and brings it into view. */
  show: (blockId: string) => void;
  /** Checks a program as saving it would, and fills in what it left out. */
  check: (program: Program) => Promise<ProgramCheck>;
  /** The program format, or the schemas of what is named. */
  format: (names: string[]) => Promise<ProgramFormat>;
}

/** Past this, a program is read a few handlers at a time. */
const MAX_PROGRAM_CHARS = 20_000;
const MAX_ISSUES = 20;

const HANDLER_INDEX = {
  type: "integer",
  minimum: 0,
  description: "Index of the handler, as read_bot_editor gives it.",
};
const TEXT = { type: "string" };
const PART = { type: "object" };

function list(items: object, description?: string): Record<string, unknown> {
  return { type: "array", items, ...(description && { description }) };
}

function object(
  properties: Record<string, object>,
  required: readonly string[] = [],
): Record<string, unknown> {
  return { type: "object", properties, required };
}

const ISSUES = list(object({ severity: TEXT, where: TEXT, message: TEXT }));

function openWorkspace(host: EditorHost): Blockly.Workspace {
  const workspace = host.workspace();
  if (!workspace) {
    throw new Error("The editor is closed.");
  }
  return workspace;
}

/** The program the blocks make now. */
function currentProgram(workspace: Blockly.Workspace): { program: Program; map: ProgramMap } {
  try {
    return generateProgramWithMap(workspace);
  } catch (error) {
    if (error instanceof GenerateError) {
      throw new Error(
        `The blocks on screen do not make a program yet: ${error.message} Ask the user to complete that block first.`,
        { cause: error },
      );
    }
    throw error;
  }
}

function snapshot(workspace: Blockly.Workspace): string {
  return JSON.stringify(Blockly.serialization.workspaces.save(workspace));
}

function issuesOf(host: EditorHost) {
  return host
    .issues()
    .slice(0, MAX_ISSUES)
    .map(({ severity, triggerLabel, message }) => ({ severity, where: triggerLabel, message }));
}

/** The handlers with the index that names them until the blocks change. */
function handlersOf(program: Program) {
  return program.handlers.map((handler, index) => ({
    index,
    trigger: formatTriggerLabel(handler.trigger, blockLocale()),
    actions: handler.actions.map((action) => action.type),
  }));
}

function handlerAt(program: Program, index: unknown): number {
  if (typeof index !== "number" || !program.handlers[index]) {
    throw new Error(
      `"handler" must be the index of a handler: the program has ${program.handlers.length}, counted from 0.`,
    );
  }
  return index;
}

function refusal({ message, location, plan }: ProgramIssue): Error {
  if (plan) {
    return new Error(`Nothing changed: this needs the ${plan} plan. ${message}`);
  }
  const where = location ? ` (at ${JSON.stringify(location)})` : "";
  return new Error(`Nothing changed, the program would be refused: ${message}${where}`);
}

/** Texts given by name; numbers and booleans are written as a member would type them. */
function texts(value: unknown, field: string): Record<string, string> {
  if (value === undefined || value === null) {
    return {};
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`"${field}" must be an object of values by name.`);
  }
  return Object.fromEntries(
    Object.entries(value).map(([name, entry]) => {
      if (typeof entry === "object" || entry === undefined) {
        throw new Error(`"${field}.${name}" must be a text, a number or a boolean.`);
      }
      return [name, String(entry)];
    }),
  );
}

function strings(value: unknown, field: string): string[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw new Error(`"${field}" must be a list of texts.`);
  }
  return value as string[];
}

function simulationInput(host: EditorHost, input: Record<string, unknown>): SimulationInput {
  const variables = input.variables ?? {};
  if (typeof variables !== "object" || Array.isArray(variables)) {
    throw new Error('"variables" must be an object of values by name.');
  }
  const form = Object.entries(texts(input.form, "form")).map(([id, value]) => [
    `modal.${id}`,
    value,
  ]);
  return {
    userName: typeof input.user_name === "string" ? input.user_name : "alice",
    userId: "100000000000000001",
    channelId: "200000000000000001",
    channelName: "general",
    roleIds: strings(input.role_ids, "role_ids"),
    memberPermissions: strings(input.permissions, "permissions") as CommandPermission[],
    options: { ...texts(input.options, "options"), ...Object.fromEntries(form) },
    variables: variables as SimulationInput["variables"],
    ...(typeof input.selected === "string" ? { selected: input.selected } : {}),
    watermark: planWatermark(host.bot().plan),
  };
}

const HANDLER_SUMMARY = object({ index: { type: "integer" }, trigger: TEXT, actions: list(TEXT) });

export function editorTools(host: EditorHost): PageTool[] {
  return [
    {
      name: "read_bot_editor",
      title: "Look at the open bot",
      description:
        "Read what the Disblock editor shows: the Discord bot, its handlers (a trigger and its actions) with their index, its subflows, the problems found, and whether changes are unsaved. Start here.",
      inputSchema: object({}),
      outputSchema: object({
        bot: TEXT,
        unsaved_changes: { type: "boolean" },
        handlers: list(HANDLER_SUMMARY),
        subflows: list(object({ name: TEXT })),
        issues: ISSUES,
        problem: TEXT,
      }),
      effect: "none",
      untrustedOutput: true,
      execute: async () => {
        const workspace = openWorkspace(host);
        const seen = {
          bot: host.bot().name,
          plan: host.bot().plan,
          unsaved_changes: host.unsaved(),
          issues: issuesOf(host),
        };
        try {
          const { program } = currentProgram(workspace);
          return {
            ...seen,
            handlers: handlersOf(program),
            subflows: (program.subflows ?? []).map(({ name, parameters }) => ({
              name,
              parameters: parameters ?? [],
            })),
          };
        } catch (error) {
          return { ...seen, problem: error instanceof Error ? error.message : String(error) };
        }
      },
    },
    {
      name: "read_program",
      title: "Read the program",
      description:
        "Read the JSON program the blocks on screen make, unsaved changes included. Name handlers or subflows to read only those; without names, everything.",
      inputSchema: object({
        handlers: list({ type: "integer" }, "Indexes of the handlers to read."),
        subflows: list(TEXT, "Names of the subflows to read."),
      }),
      outputSchema: object({
        handlers: list(object({ index: { type: "integer" }, trigger: PART, actions: list(PART) })),
        subflows: list(PART),
      }),
      effect: "none",
      untrustedOutput: true,
      execute: async (input) => {
        const { program } = currentProgram(openWorkspace(host));
        const names = strings(input.subflows, "subflows");
        const chosen = input.handlers !== undefined || input.subflows !== undefined;
        const indexes: unknown = input.handlers ?? [];
        if (!Array.isArray(indexes)) {
          throw new Error('"handlers" must be a list of indexes.');
        }
        const known = program.subflows ?? [];
        const answer = {
          handlers: (chosen ? indexes : [...program.handlers.keys()]).map((entry) => {
            const index = handlerAt(program, entry);
            return { index, ...program.handlers[index] };
          }),
          subflows: chosen
            ? names.map((name) => {
                const found = known.find((subflow) => subflow.name === name);
                if (!found) {
                  throw new Error(`There is no subflow named "${name}".`);
                }
                return found;
              })
            : known,
        };
        const size = JSON.stringify(answer).length;
        if (!chosen && size > MAX_PROGRAM_CHARS) {
          throw new Error(
            `The whole program is ${size} characters long: name the handlers or subflows to read, as read_bot_editor lists them.`,
          );
        }
        return answer;
      },
    },
    {
      name: "describe_program_format",
      title: "Read the program format",
      description:
        "Describe the program format. Without names, list every trigger, action, expression and text placeholder; with names, give their exact JSON Schema. Read it before writing a change.",
      inputSchema: object({
        names: list(TEXT, 'Names to describe, such as "slash_command" or "reply".'),
      }),
      outputSchema: object({ overview: TEXT, described: PART, $defs: PART }),
      effect: "none",
      untrustedOutput: false,
      execute: async (input) => host.format(strings(input.names, "names")),
    },
    {
      name: "change_program",
      title: "Change the blocks",
      description:
        "Add, replace or remove handlers and subflows in the editor, all at once or not at all. The user sees the new blocks at once and can undo them. Nothing is saved: the user reviews, then clicks Save. A replacement holds the whole handler, not only what changes.",
      inputSchema: object(
        {
          changes: list(
            object(
              {
                action: { type: "string", enum: CHANGE_ACTIONS },
                index: {
                  type: "integer",
                  minimum: 0,
                  description: "The handler to replace or remove, numbered before any change.",
                },
                handler: {
                  type: "object",
                  description: '{"trigger": {…}, "actions": […]}, to add or put in place.',
                },
                subflow: {
                  type: "object",
                  description: '{"name", "parameters", "actions"}, to add or put in place.',
                },
                name: { type: "string", description: "The subflow to remove." },
              },
              ["action"],
            ),
          ),
        },
        ["changes"],
      ),
      outputSchema: object({
        changed: list(TEXT),
        saved: { type: "boolean" },
        handlers: list(HANDLER_SUMMARY),
        issues: ISSUES,
      }),
      effect: "modifies",
      untrustedOutput: true,
      execute: async (input, signal) => {
        const workspace = openWorkspace(host);
        const before = snapshot(workspace);
        const change = applyChanges(currentProgram(workspace).program, readChanges(input.changes));
        const checked = await host.check(change.program);
        if ("error" in checked) {
          throw refusal(checked.error);
        }
        const { program } = checked;
        signal?.throwIfAborted();
        if (host.workspace() !== workspace || snapshot(workspace) !== before) {
          throw new Error(
            "Nothing changed: the user edited the blocks in the meantime. Read them again, then redo the change.",
          );
        }
        const opened = openProgram(program, JSON.parse(before) as OpenedProgram["workspace"]);
        if (opened.incomplete.length > 0) {
          throw new Error(
            `Nothing changed: no block can show all of ${opened.incomplete.join(", ")}. Write it another way.`,
          );
        }
        const written = change.written.map((index) => program.handlers[index]);
        const changed = [
          ...[...written, ...change.removed].map(({ trigger }) =>
            formatTriggerLabel(trigger, blockLocale()),
          ),
          ...change.subflows,
        ];
        host.apply(opened, changed);
        const { program: shown, map } = currentProgram(workspace);
        const [first] = written;
        const index = shown.handlers.findIndex((handler) => sameMeaning(handler, first));
        if (index >= 0) {
          host.show(map.handlers[index].triggerBlockId);
        }
        return {
          changed,
          saved: false,
          handlers: handlersOf(shown),
          issues: issuesOf(host),
        };
      },
    },
    {
      name: "simulate_handler",
      title: "Try a handler",
      description:
        "Run one handler in the simulator, without Discord: the messages it would send, its other actions and the variables it writes. Nothing real happens. Use it to check a change.",
      inputSchema: object(
        {
          handler: HANDLER_INDEX,
          options: { type: "object", description: "Values of the command's options, by name." },
          form: { type: "object", description: "Answers to a form's fields, by ID." },
          selected: { type: "string", description: "The value chosen in a menu." },
          variables: {
            type: "object",
            description: 'Saved values before the run, such as {"guild:score": 3}.',
          },
          user_name: { type: "string", description: "Who triggers it; alice by default." },
          role_ids: list(TEXT, "Discord IDs of that member's roles."),
          permissions: list(TEXT, 'Their permissions, such as "manage_messages".'),
        },
        ["handler"],
      ),
      outputSchema: object({
        trigger: TEXT,
        messages: list(PART),
        actions: list(TEXT),
        variables: list(PART),
        error: { type: ["string", "null"] },
      }),
      effect: "none",
      untrustedOutput: true,
      execute: async (input) => {
        const { program, map } = currentProgram(openWorkspace(host));
        const index = handlerAt(program, input.handler);
        const result = simulateHandler(program, index, simulationInput(host, input), map);
        return {
          trigger: result.trigger,
          messages: result.messages.map(
            ({ kind, content, embeds, components, poll, modal, ephemeral }) => ({
              kind,
              content,
              embeds,
              components,
              poll,
              modal,
              ephemeral,
            }),
          ),
          actions: result.actions.map((action) => action.summary),
          variables: result.variableWrites,
          error: result.error,
        };
      },
    },
    {
      name: "show_handler",
      title: "Show a handler",
      description:
        "Select a handler's blocks and bring them into view, to point the user at what you are talking about.",
      inputSchema: object({ handler: HANDLER_INDEX }, ["handler"]),
      outputSchema: object({ shown: TEXT }),
      effect: "none",
      untrustedOutput: true,
      execute: async (input) => {
        const { program, map } = currentProgram(openWorkspace(host));
        const index = handlerAt(program, input.handler);
        host.show(map.handlers[index].triggerBlockId);
        return { shown: formatTriggerLabel(program.handlers[index].trigger, blockLocale()) };
      },
    },
  ];
}
