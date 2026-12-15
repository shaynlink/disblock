/**
 * The landing's playable program: one slash command, the blocks a visitor can snap under it
 * and what running them does. A small model of the real runtime, with no network and no
 * Blockly, so the page stays light.
 */

/** The blocks of the playground, in the order they run. */
export const PLAYGROUND_STEPS = ["coins", "bonus", "role", "announce", "reply"] as const;
export type PlaygroundStep = (typeof PLAYGROUND_STEPS)[number];

/** What the visitor typed in the blocks' fields. */
export interface PlaygroundFields {
  command: string;
  coins: string;
  bonus: string;
  threshold: string;
  role: string;
  announce: string;
  reply: string;
}

/** What the bot remembers about the member between two runs. */
export interface PlaygroundMemory {
  coins: number;
  hasRole: boolean;
}

export interface PlaygroundOutput {
  kind: "role" | "announce" | "reply";
  text: string;
}

export interface PlaygroundRun {
  memory: PlaygroundMemory;
  outputs: PlaygroundOutput[];
}

export const EMPTY_MEMORY: PlaygroundMemory = { coins: 0, hasRole: false };

const MAX_NUMBER = 1_000_000;

/** A whole number between 0 and a million, whatever was typed. */
export function fieldNumber(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), MAX_NUMBER) : 0;
}

/** A command name as Discord accepts it: lowercase, no spaces, 32 characters at most. */
export function commandName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}_-]/gu, "")
    .slice(0, 32);
}

function fillPlaceholders(text: string, member: string, memory: PlaygroundMemory): string {
  return text
    .replaceAll("{user}", `@${member}`)
    .replaceAll("{member:coins}", String(memory.coins))
    .trim();
}

/** Runs the snapped blocks once, in order. `random` returns a number in [0, 1). */
export function runPlayground(
  steps: readonly PlaygroundStep[],
  fields: PlaygroundFields,
  member: string,
  before: PlaygroundMemory,
  random: () => number,
): PlaygroundRun {
  const memory = { ...before };
  const outputs: PlaygroundOutput[] = [];
  const say = (kind: "announce" | "reply", template: string) => {
    const text = fillPlaceholders(template, member, memory);
    if (text) {
      outputs.push({ kind, text });
    }
  };

  for (const step of PLAYGROUND_STEPS.filter((item) => steps.includes(item))) {
    switch (step) {
      case "coins":
        memory.coins += fieldNumber(fields.coins);
        break;
      case "bonus":
        memory.coins += 1 + Math.floor(random() * Math.max(fieldNumber(fields.bonus), 1));
        break;
      case "role":
        if (!memory.hasRole && fields.role && memory.coins >= fieldNumber(fields.threshold)) {
          memory.hasRole = true;
          outputs.push({ kind: "role", text: fields.role });
        }
        break;
      case "announce":
      case "reply":
        say(step, fields[step]);
        break;
    }
  }
  return { memory, outputs };
}
