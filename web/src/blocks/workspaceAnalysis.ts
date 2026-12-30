import * as Blockly from "blockly";
import { autocompleteCommand } from "./autocomplete.ts";
import { isTriggerBlock } from "./catalog.ts";
import { generateProgramWithMap } from "./generate.ts";
import { plainTriggerName } from "./triggerNames.ts";
import { sayIn } from "../lib/say.ts";
import { blockLocale, say, unitWord } from "./wording.ts";
import { appendBlock } from "./slotFields.ts";
import type { Scope } from "../types.ts";

export type MissingTargetKind =
  | "missing_button_handler"
  | "missing_select_handler"
  | "missing_modal_handler"
  | "missing_subflow_def";

export interface OutlineHandlerEntry {
  blockId: string;
  type: string;
  label: string;
  actionCount: number;
  handlerIndex: number | null;
  collapsed: boolean;
  disabled: boolean;
}

export interface OutlineSubflowEntry {
  blockId: string;
  name: string;
  /** Its block has no name yet: `name` is only a label. */
  unnamed: boolean;
  actionCount: number;
  callerCount: number;
  collapsed: boolean;
  disabled: boolean;
}

export interface OutlineVariableEntry {
  scope: Scope;
  name: string;
  reads: number;
  writes: number;
  /** Reads that only check whether the variable exists (`logic_var_exists`), part of `reads`. */
  checks: number;
  /** Writes by a loop naming its index or item (`flow_repeat`, `flow_for_each*`), part of `writes`. */
  loopWrites: number;
  blockIds: string[];
}

export interface OutlineOrphanEntry {
  kind: MissingTargetKind;
  targetId: string;
  sourceBlockId: string;
  sourceType: string;
}

/** Graph node ids: a trigger stack, a subflow by name, or a scoped variable. */
export type OutlineNodeId = `handler:${string}` | `subflow:${string}` | `var:${Scope}:${string}`;

/** A dependency from a trigger or subflow stack to a subflow it runs or a variable it uses. */
export interface OutlineLink {
  from: OutlineNodeId;
  to: OutlineNodeId;
  kind: "calls" | "reads" | "writes";
}

export interface WorkspaceOutline {
  handlers: OutlineHandlerEntry[];
  subflows: OutlineSubflowEntry[];
  variables: OutlineVariableEntry[];
  orphans: OutlineOrphanEntry[];
  links: OutlineLink[];
}

export function handlerNodeId(blockId: string): OutlineNodeId {
  return `handler:${blockId}`;
}

export function subflowNodeId(name: string): OutlineNodeId {
  return `subflow:${name}`;
}

export function variableNodeId(scope: Scope, name: string): OutlineNodeId {
  return `var:${scope}:${name}`;
}

function countChainBlocks(start: Blockly.Block | null): number {
  let count = 0;
  let current = start;
  while (current) {
    count += 1;
    current = current.getNextBlock();
  }
  return count;
}

function formatTriggerBlockLabel(block: Blockly.Block): string {
  const field = (name: string) => String(block.getFieldValue(name) ?? "").trim();
  const locale = blockLocale();
  const plain = locale === "en" ? null : plainTriggerName(block.type, sayIn(locale));
  if (plain) {
    return plain;
  }
  switch (block.type) {
    case "slash_command":
      return `/${field("NAME") || "command"}`;
    case "slash_subcommand": {
      const cmd = field("COMMAND") || "command";
      const grp = field("GROUP");
      const sub = field("SUBCOMMAND") || "sub";
      return grp ? `/${cmd} ${grp} ${sub}` : `/${cmd} ${sub}`;
    }
    case "user_command":
      return say("user menu “{value}”", "menu de membre « {value} »", {
        value: field("NAME") || "…",
      });
    case "message_command":
      return say("message menu “{value}”", "menu de message « {value} »", {
        value: field("NAME") || "…",
      });
    case "button_click":
      return say("button “{value}”", "bouton « {value} »", { value: field("ID") || "…" });
    case "select_menu_trigger":
      return say("select menu “{value}”", "menu de choix « {value} »", {
        value: field("ID") || "…",
      });
    case "modal_submit":
      return say("modal “{value}”", "formulaire « {value} »", { value: field("ID") || "…" });
    case "message_contains":
      return say("message contains “{value}”", "message contenant « {value} »", {
        value: field("PATTERN") || "…",
      });
    case "message_create":
      return "message created";
    case "schedule":
      return say("every {value} {value2}", "intervalle de {value} {value2}", {
        value: field("INTERVAL") || "1",
        value2: unitWord(field("UNIT") || "hours"),
      });
    case "at_time":
      return say("at timestamp {value}", "date Unix {value}", { value: field("TIMESTAMP") || "…" });
    case "calendar":
      return say("calendar at {time}", "calendrier à {time}", {
        time: `${field("HOUR")}:${field("MINUTE").padStart(2, "0")}`,
      });
    case "rss_item":
      return say("RSS item · {url}", "article RSS · {url}", { url: field("URL") });
    case "custom_event":
      return say("custom event “{value}”", "événement personnalisé « {value} »", {
        value: field("NAME") || "…",
      });
    case "autocomplete":
      return say(
        "suggestions for “{option}” of {command}",
        "suggestions pour « {option} » de {command}",
        {
          option: field("OPTION") || "…",
          command: autocompleteCommand({
            command: field("COMMAND") || say("command", "commande"),
            group: field("GROUP"),
            subcommand: field("SUBCOMMAND"),
          }),
        },
      );
    case "on_error":
      return say("failed run", "exécution échouée");
    case "webhook_received":
      return `webhook “${field("NAME") || "…"}”`;
    case "reaction_add":
      return say("reaction add", "réaction ajoutée");
    case "reaction_remove":
      return say("reaction remove", "réaction retirée");
    case "guild_scheduled_event":
      return say("guild scheduled event", "événement programmé");
    case "stage_instance_event":
      return say("stage instance event", "conférence");
    case "guild_expressions_update":
      return say("guild expressions update", "emojis ou autocollants modifiés");
    case "automod_execution":
      return say("automod execution", "AutoMod agit");
    default:
      return block.type.replace(/_/g, " ");
  }
}

function isTopTriggerCandidate(block: Blockly.Block): boolean {
  return block.type !== "subflow_def" && isTriggerBlock(block.type);
}

/** Resolves the compiled `program.handlers` index for a top-level trigger block, if runnable. */
export function findHandlerIndexForTriggerBlock(
  workspace: Blockly.Workspace,
  blockId: string,
): number | null {
  try {
    const { map } = generateProgramWithMap(workspace);
    const found = map.handlers.findIndex((entry) => entry.triggerBlockId === blockId);
    return found >= 0 ? found : null;
  } catch {
    const triggers = workspace
      .getTopBlocks(true)
      .filter((top) => top.isEnabled() && top.type !== "subflow_def" && isTopTriggerCandidate(top));
    const idx = triggers.findIndex((top) => top.id === blockId);
    return idx >= 0 ? idx : null;
  }
}

/**
 * Placeholders that read a variable inside text: `{var:x}` for this run's, `{member:x}` and
 * `{server:x}` for saved ones. A new expression each time, as it is global and stateful.
 */
export function variablePlaceholderPattern(): RegExp {
  return /\{(var|member|server):([^{}]+)\}/g;
}

/** The scope a placeholder prefix names, and back. */
export function placeholderScope(prefix: string): Scope {
  return prefix === "var" ? "local" : prefix === "member" ? "member" : "server";
}

export function scopePlaceholderPrefix(scope: Scope): "var" | Exclude<Scope, "local"> {
  return scope === "local" ? "var" : scope;
}

function extractPlaceholderVars(
  text: string,
  addVar: (scope: Scope, name: string, kind: "read" | "write", blockId: string) => void,
  blockId: string,
): void {
  const regex = /\{(var|bot|guild|channel|member|user|message|server):([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const rawScope = match[1];
    const name = (match[2] ?? "").trim();
    if (name) {
      addVar(rawScope === "var" ? "local" : (rawScope as Scope), name, "read", blockId);
    }
  }
}

/**
 * Inspects all blocks in a workspace to summarize handlers, reusable subflows,
 * local/member/server variables, and interactive component or subflow references
 * whose target block does not exist yet.
 */
export function analyzeWorkspace(workspace: Blockly.Workspace): WorkspaceOutline {
  const handlers: OutlineHandlerEntry[] = [];
  const subflows: OutlineSubflowEntry[] = [];
  const buttonHandlerIds = new Set<string>();
  const selectHandlerIds = new Set<string>();
  const modalHandlerIds = new Set<string>();
  const subflowDefNames = new Set<string>();
  const subflowCallCounts = new Map<string, number>();

  let runnableIndex = 0;
  for (const top of workspace.getTopBlocks(true)) {
    if (top.type === "subflow_def") {
      const name = String(top.getFieldValue("NAME") ?? "").trim();
      if (name && top.isEnabled()) {
        subflowDefNames.add(name);
      }
      subflows.push({
        blockId: top.id,
        name: name || say("(unnamed subflow)", "(sous-flux sans nom)"),
        unnamed: !name,
        actionCount: countChainBlocks(top.getInputTargetBlock("ACTIONS")),
        callerCount: 0,
        collapsed: top.isCollapsed(),
        disabled: !top.isEnabled(),
      });
      continue;
    }

    if (!isTopTriggerCandidate(top)) {
      continue;
    }

    const enabled = top.isEnabled();
    const handlerIndex = enabled ? runnableIndex++ : null;
    if (enabled) {
      const idVal = String(top.getFieldValue("ID") ?? "").trim();
      if (top.type === "button_click" && idVal) {
        buttonHandlerIds.add(idVal);
      } else if (top.type === "select_menu_trigger" && idVal) {
        selectHandlerIds.add(idVal);
      } else if (top.type === "modal_submit" && idVal) {
        modalHandlerIds.add(idVal);
      }
    }

    handlers.push({
      blockId: top.id,
      type: top.type,
      label: formatTriggerBlockLabel(top),
      actionCount: countChainBlocks(top.getInputTargetBlock("ACTIONS")),
      handlerIndex,
      collapsed: top.isCollapsed(),
      disabled: !enabled,
    });
  }

  const links: OutlineLink[] = [];
  const seenLinks = new Set<string>();
  const owners = new Map<string, OutlineNodeId | null>();
  /** The trigger or subflow stack a block belongs to, if any. */
  const ownerOf = (blockId: string): OutlineNodeId | null => {
    const cached = owners.get(blockId);
    if (cached !== undefined) {
      return cached;
    }
    const root = workspace.getBlockById(blockId)?.getRootBlock() ?? null;
    let owner: OutlineNodeId | null = null;
    if (root?.type === "subflow_def") {
      const name = String(root.getFieldValue("NAME") ?? "").trim();
      owner = name ? subflowNodeId(name) : null;
    } else if (root && isTopTriggerCandidate(root)) {
      owner = handlerNodeId(root.id);
    }
    owners.set(blockId, owner);
    return owner;
  };
  const addLink = (blockId: string, to: OutlineNodeId, kind: OutlineLink["kind"]) => {
    const from = ownerOf(blockId);
    if (!from) {
      return;
    }
    const key = `${from}\u0000${to}\u0000${kind}`;
    if (!seenLinks.has(key)) {
      seenLinks.add(key);
      links.push({ from, to, kind });
    }
  };

  const varMap = new Map<string, OutlineVariableEntry>();
  const addVar = (
    scope: Scope,
    name: string,
    op: "read" | "write",
    blockId: string,
    origin: "block" | "check" | "loop" = "block",
  ) => {
    const cleanName = name.trim();
    if (!cleanName) {
      return;
    }
    addLink(blockId, variableNodeId(scope, cleanName), op === "read" ? "reads" : "writes");
    const key = `${scope}:${cleanName}`;
    let entry = varMap.get(key);
    if (!entry) {
      entry = {
        scope,
        name: cleanName,
        reads: 0,
        writes: 0,
        checks: 0,
        loopWrites: 0,
        blockIds: [],
      };
      varMap.set(key, entry);
    }
    if (op === "read") {
      entry.reads += 1;
    } else {
      entry.writes += 1;
    }
    if (origin === "check") {
      entry.checks += 1;
    } else if (origin === "loop") {
      entry.loopWrites += 1;
    }
    if (!entry.blockIds.includes(blockId)) {
      entry.blockIds.push(blockId);
    }
  };

  const orphans: OutlineOrphanEntry[] = [];
  const seenOrphans = new Set<string>();
  const addOrphan = (
    kind: MissingTargetKind,
    targetId: string,
    sourceBlockId: string,
    sourceType: string,
  ) => {
    const clean = targetId.trim();
    if (!clean || clean.includes("{")) {
      return;
    }
    const dedupe = `${kind}:${clean}`;
    if (seenOrphans.has(dedupe)) {
      return;
    }
    seenOrphans.add(dedupe);
    orphans.push({ kind, targetId: clean, sourceBlockId, sourceType });
  };

  for (const block of workspace.getAllBlocks(false)) {
    if (!block.isEnabled()) {
      continue;
    }
    if (block.type === "variable_get" || block.type === "logic_var_exists") {
      const scope = (block.getFieldValue("SCOPE") as Scope | null) ?? "member";
      const origin = block.type === "logic_var_exists" ? "check" : "block";
      addVar(scope, String(block.getFieldValue("NAME") ?? ""), "read", block.id, origin);
    } else if (block.type === "variable_set" || block.type === "variable_change") {
      const scope = (block.getFieldValue("SCOPE") as Scope | null) ?? "member";
      addVar(scope, String(block.getFieldValue("NAME") ?? ""), "write", block.id);
    } else if (block.type === "flow_repeat") {
      const indexVar = String(block.getFieldValue("INDEX_VAR") ?? "").trim();
      if (indexVar) {
        addVar("local", indexVar, "write", block.id, "loop");
      }
    } else if (block.type === "flow_for_each" || block.type === "flow_for_each_value") {
      addVar("local", String(block.getFieldValue("ITEM_VAR") ?? ""), "write", block.id, "loop");
      if (block.type === "flow_for_each_value") {
        const indexVar = String(block.getFieldValue("INDEX_VAR") ?? "").trim();
        if (indexVar) {
          addVar("local", indexVar, "write", block.id, "loop");
        }
      }
    } else if (block.type === "component_button") {
      const id = String(block.getFieldValue("ID") ?? "").trim();
      if (id && !buttonHandlerIds.has(id)) {
        addOrphan("missing_button_handler", id, block.id, block.type);
      }
    } else if (
      block.type === "component_select_menu" ||
      block.type === "component_entity_select_menu"
    ) {
      const id = String(block.getFieldValue("ID") ?? "").trim();
      if (id && !selectHandlerIds.has(id)) {
        addOrphan("missing_select_handler", id, block.id, block.type);
      }
    } else if (block.type === "show_modal") {
      const id = String(block.getFieldValue("ID") ?? "").trim();
      if (id && !modalHandlerIds.has(id)) {
        addOrphan("missing_modal_handler", id, block.id, block.type);
      }
    } else if (block.type === "subflow_call") {
      const name = String(block.getFieldValue("NAME") ?? "").trim();
      if (name) {
        subflowCallCounts.set(name, (subflowCallCounts.get(name) ?? 0) + 1);
        addLink(block.id, subflowNodeId(name), "calls");
        if (!subflowDefNames.has(name)) {
          addOrphan("missing_subflow_def", name, block.id, block.type);
        }
      }
    }

    for (const input of block.inputList) {
      for (const field of input.fieldRow) {
        const val = field.getValue();
        if (typeof val === "string" && val.includes("{")) {
          extractPlaceholderVars(val, addVar, block.id);
        }
      }
    }
  }

  for (const subflow of subflows) {
    subflow.callerCount = subflowCallCounts.get(subflow.name) ?? 0;
  }

  const variables = [...varMap.values()].sort((a, b) =>
    `${a.scope}:${a.name}`.localeCompare(`${b.scope}:${b.name}`),
  );

  return { handlers, subflows, variables, orphans, links };
}

/** Finds an existing handler or subflow definition block matching a component or subflow call. */
export function findTargetBlockForReference(
  workspace: Blockly.Workspace,
  sourceBlock: Blockly.Block,
): Blockly.Block | null {
  const id = String(sourceBlock.getFieldValue("ID") ?? "").trim();
  const name = String(sourceBlock.getFieldValue("NAME") ?? "").trim();

  let targetType: string | null = null;
  let fieldName: string | null = null;
  let expected = "";

  if (sourceBlock.type === "component_button") {
    targetType = "button_click";
    fieldName = "ID";
    expected = id;
  } else if (
    sourceBlock.type === "component_select_menu" ||
    sourceBlock.type === "component_entity_select_menu"
  ) {
    targetType = "select_menu_trigger";
    fieldName = "ID";
    expected = id;
  } else if (sourceBlock.type === "show_modal") {
    targetType = "modal_submit";
    fieldName = "ID";
    expected = id;
  } else if (sourceBlock.type === "subflow_call") {
    targetType = "subflow_def";
    fieldName = "NAME";
    expected = name;
  }

  if (!targetType || !fieldName || !expected) {
    return null;
  }

  for (const top of workspace.getTopBlocks(true)) {
    if (top.type === targetType && String(top.getFieldValue(fieldName) ?? "").trim() === expected) {
      return top;
    }
  }
  return null;
}

/** Creates a missing button/select/modal handler or subflow stub block cleanly below existing blocks. */
export function createMissingTargetBlock(
  workspace: Blockly.Workspace,
  kind: MissingTargetKind,
  targetId: string,
): Blockly.Block {
  let baseY = 40;
  for (const top of workspace.getTopBlocks(true)) {
    if (top instanceof Blockly.BlockSvg) {
      const rect = top.getBoundingRectangle();
      baseY = Math.max(baseY, rect.bottom + 48);
    } else {
      baseY = Math.max(baseY, top.getRelativeToSurfaceXY().y + 180);
    }
  }

  let state: Blockly.serialization.blocks.State;
  switch (kind) {
    case "missing_button_handler":
      state = {
        type: "button_click",
        x: 40,
        y: baseY,
        fields: { ID: targetId },
        inputs: {
          ACTIONS: {
            block: {
              type: "reply",
              fields: {
                CONTENT: say(
                  "Handled click for {targetId}!",
                  "Clic sur {targetId} pris en compte !",
                  { targetId },
                ),
                EPHEMERAL: true,
              },
            },
          },
        },
      };
      break;
    case "missing_select_handler":
      state = {
        type: "select_menu_trigger",
        x: 40,
        y: baseY,
        fields: { ID: targetId },
        inputs: {
          ACTIONS: {
            block: {
              type: "reply",
              fields: {
                CONTENT: say("Selected: {selected}", "Choix : {selected}"),
                EPHEMERAL: true,
              },
            },
          },
        },
      };
      break;
    case "missing_modal_handler":
      state = {
        type: "modal_submit",
        x: 40,
        y: baseY,
        fields: { ID: targetId },
        inputs: {
          ACTIONS: {
            block: {
              type: "reply",
              fields: {
                CONTENT: say("Thanks for submitting!", "Merci, votre réponse est envoyée !"),
                EPHEMERAL: true,
              },
            },
          },
        },
      };
      break;
    case "missing_subflow_def":
      state = {
        type: "subflow_def",
        x: 40,
        y: baseY,
        fields: { NAME: targetId },
      };
      break;
  }

  Blockly.Events.setGroup(true);
  try {
    return appendBlock(state, workspace);
  } finally {
    Blockly.Events.setGroup(false);
  }
}
