import { simulateHandler, type SimulationInput, type SimulationResult } from "./simulate.ts";
import type { ProgramMap } from "./generate.ts";
import type { Program } from "../types.ts";
import { say } from "./wording.ts";

export interface ScenarioAssertion {
  expectNoError: boolean;
  responseContains?: string;
  minActions?: number;
  expectedVar?: { key: string; value: string };
}

export interface BotTestScenario {
  id: string;
  name: string;
  triggerIndex: number;
  triggerLabel: string;
  input: SimulationInput;
  assertion: ScenarioAssertion;
}

export interface ScenarioEvaluation {
  scenarioId: string;
  passed: boolean;
  reasons: string[];
  result: SimulationResult;
}

function scenarioStorageKey(botId: string): string {
  return `disblock_scenarios:${botId}`;
}

/** Loads saved simulation regression scenarios for a bot from localStorage. */
export function loadScenarios(botId: string): BotTestScenario[] {
  try {
    if (typeof window === "undefined") {
      return [];
    }
    const raw = window.localStorage.getItem(scenarioStorageKey(botId));
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as BotTestScenario[]) : [];
  } catch {
    return [];
  }
}

/** Persists simulation regression scenarios for a bot into localStorage. */
export function saveScenarios(botId: string, scenarios: BotTestScenario[]): void {
  try {
    if (typeof window === "undefined") {
      return;
    }
    window.localStorage.setItem(scenarioStorageKey(botId), JSON.stringify(scenarios));
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

function collectMessageText(result: SimulationResult): string {
  const chunks: string[] = [];
  for (const msg of result.messages) {
    if (msg.content) chunks.push(msg.content);
    for (const embed of msg.embeds ?? []) {
      if (embed.title) chunks.push(embed.title);
      if (embed.description) chunks.push(embed.description);
      for (const field of embed.fields) {
        chunks.push(field.name, field.value);
      }
    }
  }
  return chunks.join("\n").toLowerCase();
}

/** Executes one saved simulation scenario against `program` and checks its assertions. */
export function evaluateScenario(
  program: Program,
  scenario: BotTestScenario,
  map?: ProgramMap | null,
): ScenarioEvaluation {
  const result = simulateHandler(program, scenario.triggerIndex, scenario.input, map);
  const reasons: string[] = [];
  const { assertion } = scenario;

  if (assertion.expectNoError && result.error) {
    reasons.push(
      say("Simulation error: {error}", "Erreur de simulation : {error}", { error: result.error }),
    );
  }

  const needle = assertion.responseContains?.trim();
  if (needle) {
    const haystack = collectMessageText(result);
    if (!haystack.includes(needle.toLowerCase())) {
      reasons.push(
        say(
          'Expected response text to contain "{needle}".',
          "La réponse devait contenir « {needle} ».",
          { needle },
        ),
      );
    }
  }

  if (typeof assertion.minActions === "number" && assertion.minActions > 0) {
    const totalEffects = result.messages.length + result.actions.length;
    if (totalEffects < assertion.minActions) {
      reasons.push(
        say(
          "Expected at least {minActions} effect(s), got {totalEffects}.",
          "Au moins {minActions} effet(s) attendu(s), {totalEffects} obtenu(s).",
          { minActions: assertion.minActions, totalEffects },
        ),
      );
    }
  }

  if (assertion.expectedVar?.key.trim()) {
    const rawKey = assertion.expectedVar.key.trim();
    const expectedVal = assertion.expectedVar.value;
    const match = result.variableWrites.find(
      (write) => `${write.scope}:${write.name}` === rawKey || write.name === rawKey,
    );
    if (!match) {
      reasons.push(
        say(
          'Variable "{rawKey}" was not written.',
          "La variable « {rawKey} » n'a pas été écrite.",
          { rawKey },
        ),
      );
    } else if (String(match.value) !== expectedVal) {
      reasons.push(
        say(
          'Expected "{rawKey}" to equal "{expectedVal}", got "{matchValue}".',
          "« {rawKey} » devait valoir « {expectedVal} », mais vaut « {matchValue} ».",
          { rawKey, expectedVal, matchValue: String(match.value) },
        ),
      );
    }
  }

  return {
    scenarioId: scenario.id,
    passed: reasons.length === 0,
    reasons,
    result,
  };
}
