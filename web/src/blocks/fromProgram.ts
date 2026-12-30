/**
 * Opens in the editor a program that was saved without blocks, through the API for instance. The
 * triggers that did not change keep their blocks as they were laid out; the others are drawn from
 * the program, and compared with it so that nothing is lost without a word.
 */
import * as Blockly from "blockly";
import { type BotCanvas, programCanvas } from "../canvas/canvas.ts";
import { canvasOfProgram, readCanvases } from "../canvas/read.ts";
import type { CalendarRepeat, Handler, Program, Subflow } from "../types.ts";
import { CANVASES_KEY, canvasBlocks } from "./botCanvases.ts";
import { type BotLanguages, LANGUAGES_KEY } from "./botLanguages.ts";
import { WEEKDAYS } from "./calendar.ts";
import { generateProgramWithMap } from "./generate.ts";
import { mergeBlocks, saveBlock } from "./mergeStacks.ts";
import {
  COMMAND_CONTEXTS,
  COMMAND_INSTALLATIONS,
  handlerState,
  subflowState,
} from "./programBlocks.ts";
import { formatTriggerLabel } from "./programDiff.ts";
import { loadProgram } from "./slotFields.ts";
import { blockLocale } from "./wording.ts";

type BlockState = Blockly.serialization.blocks.State;

export interface WorkspaceState {
  blocks?: { blocks?: BlockState[]; [key: string]: unknown };
  [key: string]: unknown;
}

export interface OpenedProgram {
  workspace: WorkspaceState;
  /** The stacks that are new or changed, to lay out once their size is known. */
  placed: string[];
  /** The triggers and subflows whose blocks do not say all that the program does. */
  incomplete: string[];
}

// Comparing programs.

type Part = Record<string, unknown>;

/** What a part of a program means when it leaves entries out, or writes them another way. */
function withDefaults(part: Part): Part {
  const sorted = (chosen: unknown, order: readonly string[]) =>
    order.filter((entry) =>
      (Array.isArray(chosen) && chosen.length > 0 ? chosen : [order[0]]).includes(entry),
    );
  if (part.canvas) {
    // The file of a canvas is drawn from it, and takes its name.
    return { canvas: part.canvas };
  }
  switch (part.type) {
    case "has_permission":
      return part.permission === "everyone" ? { type: "boolean", value: true } : part;
    case "slash_command":
    case "slash_subcommand":
    case "user_command":
    case "message_command":
      return {
        ...part,
        contexts: sorted(part.contexts, COMMAND_CONTEXTS),
        integration_types: sorted(part.integration_types, COMMAND_INSTALLATIONS),
        default_permission: part.default_permission === "everyone" ? null : part.default_permission,
      };
    case "select_menu":
    case "entity_select_menu":
      // The trigger of a menu has the same type, and no rows.
      return "disabled" in part
        ? {
            ...part,
            min_values: part.min_values ?? 1,
            max_values: part.max_values ?? 1,
            channel_types: part.kind === "channel" ? part.channel_types : null,
          }
        : part;
    case "suggest":
      return { ...part, only_matching: part.only_matching ?? true };
    case "calendar": {
      const repeat = part.repeat as CalendarRepeat;
      return repeat.type === "weekly"
        ? {
            ...part,
            repeat: { ...repeat, days: WEEKDAYS.filter((day) => repeat.days.includes(day)) },
          }
        : part;
    }
    case "webhook_received":
      return { ...part, signature_algorithm: part.signature_algorithm ?? "none" };
    case "http_request": {
      const retry = part.retry as { attempts: number } | null | undefined;
      return {
        ...part,
        timeout_seconds: part.timeout_seconds ?? 5,
        retry: retry && retry.attempts > 1 ? retry : null,
      };
    }
    case "create_channel":
      return { ...part, slowmode_seconds: part.slowmode_seconds || null };
    default:
      return part;
  }
}

/** The entries that say something else when they are false than when they are left out. */
const TELLS_FALSE = new Set(["archived", "locked"]);

/** A part of a program without what says nothing, for two ways to write it to compare equal. */
function meaning(value: unknown, name = ""): unknown {
  if (value === null || value === undefined || value === "") {
    return undefined;
  }
  if (value === false) {
    return TELLS_FALSE.has(name) ? false : undefined;
  }
  if (typeof value === "string") {
    return value.trim() || value;
  }
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map((entry) => meaning(entry) ?? null) : undefined;
  }
  if (typeof value === "object") {
    const entries = Object.entries(withDefaults(value as Part))
      .map(([key, entry]): [string, unknown] => [key, meaning(entry, key)])
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : 1));
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }
  return value;
}

/** Whether two parts of a program do the same, whatever the way they are written. */
export function sameMeaning(left: unknown, right: unknown): boolean {
  return JSON.stringify(meaning(left)) === JSON.stringify(meaning(right));
}

// Reading blocks.

/** A trigger or a subflow of a program, with the block that holds it. */
interface Stack {
  blockId: string;
  /** What tells it from the others, whatever its actions. */
  identity: string;
  part: Handler | Subflow;
}

function identityOf(part: Handler | Subflow): string {
  if (!("trigger" in part)) {
    return `subflow ${part.name}`;
  }
  const trigger: Part = part.trigger;
  return JSON.stringify(
    ["type", "command", "group", "subcommand", "name", "id", "pattern", "kind"].map(
      (entry) => trigger[entry] ?? null,
    ),
  );
}

function labelOf(part: Handler | Subflow): string {
  return "trigger" in part ? formatTriggerLabel(part.trigger, blockLocale()) : part.name;
}

/** The program the blocks of a workspace make, stack by stack. */
function stacksOf(workspace: Blockly.Workspace): Stack[] {
  const { program, map } = generateProgramWithMap(workspace);
  const stack = (blockId: string, part: Handler | Subflow) => ({
    blockId,
    identity: identityOf(part),
    part,
  });
  return [
    ...(program.subflows ?? []).map((subflow, index) =>
      stack(map.subflows?.[index].defBlockId ?? "", subflow),
    ),
    ...program.handlers.map((handler, index) => stack(map.handlers[index].triggerBlockId, handler)),
  ];
}

function withWorkspace<T>(state: object, read: (workspace: Blockly.Workspace) => T): T {
  const workspace = new Blockly.Workspace();
  try {
    loadProgram(state, workspace);
    return read(workspace);
  } finally {
    workspace.dispose();
  }
}

function sameStacks(left: readonly Stack[], right: readonly Stack[]): boolean {
  const written = (stacks: readonly Stack[]) =>
    stacks.map(({ part }) => JSON.stringify(part)).sort();
  return JSON.stringify(written(left)) === JSON.stringify(written(right));
}

// Laying out.

const LEFT = 40;
const TOP = 40;
/** The room left for a stack before its size is known. */
const STACK_HEIGHT = 240;

function takeFirst<T>(list: T[], matches: (entry: T) => boolean): T | null {
  const index = list.findIndex(matches);
  return index === -1 ? null : list.splice(index, 1)[0];
}

function translatesInto(value: unknown, locale: string): boolean {
  if (!value || typeof value !== "object") {
    return false;
  }
  return Object.entries(value).some(([key, entry]: [string, unknown]) =>
    key.endsWith("_localizations")
      ? Object.hasOwn((entry ?? {}) as object, locale)
      : translatesInto(entry, locale),
  );
}

/**
 * The languages of the bot. A translation into the main one is set aside by the blocks, so the
 * main language is left to choose again when the program holds such translations.
 */
function languagesFor(program: Program, before: WorkspaceState | null): Partial<WorkspaceState> {
  const languages = before?.[LANGUAGES_KEY] as BotLanguages | undefined;
  return languages?.main && translatesInto(program, languages.main)
    ? { [LANGUAGES_KEY]: { ...languages, main: null } }
    : {};
}

/** The canvases of the editor, with those of the program as it has them. */
function canvasesFor(program: Program, before: WorkspaceState | null): BotCanvas[] {
  const known = readCanvases(before?.[CANVASES_KEY]);
  const published = new Map(
    (program.canvases ?? []).map((canvas) => {
      const same = known.find(({ id }) => id === canvas.id);
      return [
        canvas.id,
        same && sameMeaning(programCanvas(same), canvas) ? same : canvasOfProgram(canvas, same),
      ];
    }),
  );
  return [
    ...known.map((canvas) => published.get(canvas.id) ?? canvas),
    ...[...published.values()].filter(({ id }) => !known.some((canvas) => canvas.id === id)),
  ];
}

/** The canvases that lost something of what the program draws. */
function incompleteCanvases(program: Program, canvases: readonly BotCanvas[]): string[] {
  return (program.canvases ?? [])
    .filter((published) => {
      const canvas = canvases.find(({ id }) => id === published.id);
      return !canvas || !sameMeaning(programCanvas(canvas), published);
    })
    .map(({ name }) => name);
}

function positionOf(block: Blockly.Block): { x: number; y: number } {
  const { x, y } = block.getRelativeToSurfaceXY();
  return { x, y };
}

interface Placed {
  states: BlockState[];
  placed: string[];
}

/** The older blocks, changed only where the program changed. */
function combined(older: Blockly.Workspace, newer: Blockly.Workspace, merge: boolean): Placed {
  const olderStacks = stacksOf(older);
  const changed: Stack[] = [];
  const states = new Map<string, BlockState>();
  const placed: string[] = [];
  const left = [...olderStacks];
  for (const stack of stacksOf(newer)) {
    const same = takeFirst(left, ({ part }) => JSON.stringify(part) === JSON.stringify(stack.part));
    const block = same && older.getBlockById(same.blockId);
    if (same && block) {
      states.set(same.blockId, { ...saveBlock(block), ...positionOf(block) });
    } else {
      changed.push(stack);
    }
  }
  const added: BlockState[] = [];
  for (const stack of changed) {
    const block = newer.getBlockById(stack.blockId);
    const before = takeFirst(left, ({ identity }) => identity === stack.identity);
    const beforeBlock = before && older.getBlockById(before.blockId);
    if (!block) {
      continue;
    }
    if (before && beforeBlock) {
      const state = merge ? mergeBlocks(beforeBlock, block) : saveBlock(block);
      states.set(before.blockId, { ...state, id: before.blockId, ...positionOf(beforeBlock) });
      placed.push(before.blockId);
    } else {
      added.push(saveBlock(block));
      placed.push(stack.blockId);
    }
  }
  const inProgram = new Set(olderStacks.map(({ blockId }) => blockId));
  const tops = older.getTopBlocks(true);
  const kept = tops.flatMap((block): BlockState[] => {
    const state = states.get(block.id);
    if (state) {
      return [state];
    }
    if (inProgram.has(block.id)) {
      return [];
    }
    const saved = Blockly.serialization.blocks.save(block, { addCoordinates: true });
    return saved ? [saved] : [];
  });
  const x = Math.min(...kept.map((state) => state.x ?? LEFT), Infinity);
  const bottom = Math.max(...kept.map((state) => (state.y ?? 0) + STACK_HEIGHT), TOP);
  return {
    states: [
      ...kept,
      ...added.map((state, index) => ({
        ...state,
        x: Number.isFinite(x) ? x : LEFT,
        y: bottom + index * STACK_HEIGHT,
      })),
    ],
    placed,
  };
}

/**
 * The blocks of a program, from those the bot had before.
 *
 * @throws {GenerateError} when the program holds what no block can.
 */
export function openProgram(program: Program, before: WorkspaceState | null): OpenedProgram {
  const canvases = canvasesFor(program, before);
  const base: WorkspaceState = {
    ...before,
    ...languagesFor(program, before),
    ...(canvases.length > 0 ? { [CANVASES_KEY]: canvases } : {}),
  };
  const withBlocks = (blocks: readonly BlockState[]): WorkspaceState => ({
    ...base,
    blocks: { ...base.blocks, blocks: [...blocks] },
  });
  const parts = [...(program.subflows ?? []), ...program.handlers];
  const drawn = withBlocks(
    parts.map((part, index) => ({
      ...("trigger" in part ? handlerState(part) : subflowState(part)),
      x: LEFT,
      y: TOP + index * STACK_HEIGHT,
    })),
  );

  return withWorkspace(drawn, (newer) => {
    for (const block of canvasBlocks(newer)) {
      block.followCanvas_();
    }
    const stacks = stacksOf(newer);
    const incomplete = [
      ...parts.filter((part, index) => !sameMeaning(part, stacks[index]?.part)).map(labelOf),
      ...incompleteCanvases(program, canvases),
    ];
    const attempt = (merge: boolean): OpenedProgram | null => {
      try {
        const { states, placed } = withWorkspace(base, (older) => combined(older, newer, merge));
        const workspace = withBlocks(states);
        return withWorkspace(workspace, (result) => sameStacks(stacksOf(result), stacks))
          ? { workspace, placed, incomplete }
          : null;
      } catch {
        // The older blocks cannot be read: the program is drawn without them.
        return null;
      }
    };
    return (
      attempt(true) ??
      attempt(false) ?? {
        workspace: withBlocks(
          newer.getTopBlocks(true).map((block) => ({
            ...saveBlock(block),
            ...positionOf(block),
          })),
        ),
        placed: newer.getTopBlocks(true).map((block) => block.id),
        incomplete,
      }
    );
  });
}

const STACK_GAP = 48;

/** Moves stacks down until those just placed cover nothing, and nothing covers them. */
export function spreadStacks(workspace: Blockly.WorkspaceSvg, placed: readonly string[]): void {
  // Blocks are measured once drawn, and a move the user did not make is not theirs to undo.
  Blockly.renderManagement.triggerQueuedRenders(workspace);
  Blockly.Events.disable();
  try {
    moveApart(workspace, new Set(placed));
  } finally {
    Blockly.Events.enable();
  }
}

function moveApart(workspace: Blockly.WorkspaceSvg, moving: Set<string>): void {
  const settled: Blockly.BlockSvg[] = [];
  for (const block of workspace.getTopBlocks(true)) {
    for (let index = 0; index < settled.length;) {
      const bounds = block.getBoundingRectangle();
      const other = settled[index].getBoundingRectangle();
      const covers = bounds.intersects(other);
      if (covers && (moving.has(block.id) || moving.has(settled[index].id))) {
        block.moveBy(0, other.bottom + STACK_GAP - bounds.top);
        moving.add(block.id);
        index = 0;
      } else {
        index += 1;
      }
    }
    settled.push(block);
  }
}
