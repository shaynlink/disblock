import type { Handler, Program, Subflow } from "../types.ts";

/** One change an assistant asks for. Handlers are named by their index before any change. */
export type ProgramChange =
  | { action: "add_handler"; handler: Handler }
  | { action: "replace_handler"; index: number; handler: Handler }
  | { action: "remove_handler"; index: number }
  | { action: "put_subflow"; subflow: Subflow }
  | { action: "remove_subflow"; name: string };

export const CHANGE_ACTIONS: readonly ProgramChange["action"][] = [
  "add_handler",
  "replace_handler",
  "remove_handler",
  "put_subflow",
  "remove_subflow",
];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function handlerOf(value: unknown, where: string): Handler {
  if (!isObject(value) || !isObject(value.trigger) || !Array.isArray(value.actions)) {
    throw new Error(`${where}: "handler" must be {"trigger": {…}, "actions": [ … ]}.`);
  }
  return value as unknown as Handler;
}

function subflowOf(value: unknown, where: string): Subflow {
  if (!isObject(value) || typeof value.name !== "string" || !Array.isArray(value.actions)) {
    throw new Error(`${where}: "subflow" must be {"name": "…", "actions": [ … ]}.`);
  }
  return value as unknown as Subflow;
}

/** Reads the changes an assistant sent, whose shape nothing guarantees. */
export function readChanges(value: unknown): ProgramChange[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('"changes" must be a list with at least one change.');
  }
  return value.map((change: unknown, position): ProgramChange => {
    const where = `changes[${position}]`;
    const action = isObject(change) ? change.action : undefined;
    if (!isObject(change) || !CHANGE_ACTIONS.some((known) => known === action)) {
      throw new Error(`${where}: "action" must be one of ${CHANGE_ACTIONS.join(", ")}.`);
    }
    const index = () => {
      if (!Number.isInteger(change.index)) {
        throw new Error(`${where}: "index" must be the index of a handler.`);
      }
      return change.index as number;
    };
    switch (action as ProgramChange["action"]) {
      case "add_handler":
        return { action: "add_handler", handler: handlerOf(change.handler, where) };
      case "replace_handler":
        return {
          action: "replace_handler",
          index: index(),
          handler: handlerOf(change.handler, where),
        };
      case "remove_handler":
        return { action: "remove_handler", index: index() };
      case "put_subflow":
        return { action: "put_subflow", subflow: subflowOf(change.subflow, where) };
      case "remove_subflow":
        if (typeof change.name !== "string") {
          throw new Error(`${where}: "name" must be the name of a subflow.`);
        }
        return { action: "remove_subflow", name: change.name };
    }
  });
}

export interface ChangedProgram {
  program: Program;
  /** Where the handlers added or put in place are, in `program`. */
  written: number[];
  removed: Handler[];
  /** Names of the subflows added, put in place or removed. */
  subflows: string[];
}

/** Makes the changes, all of them or none. */
export function applyChanges(program: Program, changes: readonly ProgramChange[]): ChangedProgram {
  const handlers: (Handler | null)[] = [...program.handlers];
  const added: Handler[] = [];
  let subflows = [...(program.subflows ?? [])];
  const written: Handler[] = [];
  const removed: Handler[] = [];
  const names: string[] = [];
  const touched = new Set<number>();

  const existing = (index: number): Handler => {
    const handler = program.handlers[index];
    if (!handler) {
      throw new Error(
        `There is no handler ${index}: the program has ${program.handlers.length}, counted from 0.`,
      );
    }
    if (touched.has(index)) {
      throw new Error(`Handler ${index} is changed twice: send one change for it.`);
    }
    touched.add(index);
    return handler;
  };

  for (const change of changes) {
    switch (change.action) {
      case "add_handler":
        added.push(change.handler);
        written.push(change.handler);
        break;
      case "replace_handler":
        existing(change.index);
        handlers[change.index] = change.handler;
        written.push(change.handler);
        break;
      case "remove_handler":
        removed.push(existing(change.index));
        handlers[change.index] = null;
        break;
      case "put_subflow": {
        const { subflow } = change;
        const at = subflows.findIndex((item) => item.name === subflow.name);
        subflows = at < 0 ? [...subflows, subflow] : subflows.with(at, subflow);
        names.push(subflow.name);
        break;
      }
      case "remove_subflow":
        if (!subflows.some((item) => item.name === change.name)) {
          throw new Error(`There is no subflow named "${change.name}".`);
        }
        subflows = subflows.filter((item) => item.name !== change.name);
        names.push(change.name);
        break;
    }
  }
  const after = [...handlers.filter((handler) => handler !== null), ...added];
  return {
    program: { ...program, handlers: after, subflows },
    written: written.map((handler) => after.indexOf(handler)),
    removed,
    subflows: names,
  };
}
