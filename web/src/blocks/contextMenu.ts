import * as Blockly from "blockly";
import { isTriggerBlock } from "./catalog.ts";
import { canExtractToSubflow } from "./subflowRefactor.ts";
import { variableOfBlock } from "./variableRefactor.ts";
import type { Scope } from "../types.ts";
import { findTargetBlockForReference } from "./workspaceAnalysis.ts";
import { say } from "./wording.ts";

export interface WorkspaceContextActions {
  onTestTrigger: (triggerBlock: Blockly.Block) => void;
  onJumpToTarget: (sourceBlock: Blockly.Block, targetBlock: Blockly.Block) => void;
  onExtractSubflow?: (startBlock: Blockly.Block) => void;
  onRenameVariable?: (scope: Scope, name: string) => void;
  /** The rename entry's text, in the interface's language. */
  renameVariableLabel?: () => string;
}

const workspaceActions = new WeakMap<Blockly.Workspace, WorkspaceContextActions>();
let registered = false;

const REFERENCE_BLOCK_TYPES = new Set([
  "component_button",
  "component_select_menu",
  "component_entity_select_menu",
  "show_modal",
  "subflow_call",
]);

function isRootTrigger(block: Blockly.Block): boolean {
  return block.getParent() === null && block.type !== "subflow_def" && isTriggerBlock(block.type);
}

/** Registers Disblock right-click menu entries once and binds per-workspace callbacks. */
export function registerWorkspaceContextActions(
  workspace: Blockly.Workspace,
  actions: WorkspaceContextActions,
): () => void {
  workspaceActions.set(workspace, actions);

  if (!registered) {
    registered = true;
    const registry = Blockly.ContextMenuRegistry.registry;

    if (!registry.getItem("disblock_test_trigger")) {
      registry.register({
        id: "disblock_test_trigger",
        scopeType: Blockly.ContextMenuRegistry.ScopeType.BLOCK,
        displayText: () =>
          say("Test trigger in Simulator", "Tester ce déclencheur dans le simulateur"),
        weight: 2,
        preconditionFn: (scope) => {
          const block = scope.block;
          if (!block || !workspaceActions.has(block.workspace) || !isRootTrigger(block)) {
            return "hidden";
          }
          return block.isEnabled() ? "enabled" : "disabled";
        },
        callback: (scope) => {
          const block = scope.block;
          if (!block) {
            return;
          }
          workspaceActions.get(block.workspace)?.onTestTrigger(block);
        },
      });
    }

    if (!registry.getItem("disblock_jump_target")) {
      registry.register({
        id: "disblock_jump_target",
        scopeType: Blockly.ContextMenuRegistry.ScopeType.BLOCK,
        displayText: () =>
          say("Jump to linked handler / subflow", "Aller au déclencheur ou au sous-flux lié"),
        weight: 3,
        preconditionFn: (scope) => {
          const block = scope.block;
          if (
            !block ||
            !workspaceActions.has(block.workspace) ||
            !REFERENCE_BLOCK_TYPES.has(block.type)
          ) {
            return "hidden";
          }
          return findTargetBlockForReference(block.workspace, block) ? "enabled" : "disabled";
        },
        callback: (scope) => {
          const block = scope.block;
          if (!block) {
            return;
          }
          const target = findTargetBlockForReference(block.workspace, block);
          if (target) {
            workspaceActions.get(block.workspace)?.onJumpToTarget(block, target);
          }
        },
      });
    }

    if (!registry.getItem("disblock_extract_subflow")) {
      registry.register({
        id: "disblock_extract_subflow",
        scopeType: Blockly.ContextMenuRegistry.ScopeType.BLOCK,
        displayText: () => say("Extract chain to Subflow…", "Extraire la suite dans un sous-flux…"),
        weight: 4,
        preconditionFn: (scope) => {
          const block = scope.block;
          const actions = block ? workspaceActions.get(block.workspace) : undefined;
          if (!block || !actions?.onExtractSubflow || !canExtractToSubflow(block)) {
            return "hidden";
          }
          return block.isEnabled() ? "enabled" : "disabled";
        },
        callback: (scope) => {
          const block = scope.block;
          if (!block) {
            return;
          }
          workspaceActions.get(block.workspace)?.onExtractSubflow?.(block);
        },
      });
    }

    if (!registry.getItem("disblock_rename_variable")) {
      registry.register({
        id: "disblock_rename_variable",
        scopeType: Blockly.ContextMenuRegistry.ScopeType.BLOCK,
        displayText: (scope) => {
          const actions = scope.block ? workspaceActions.get(scope.block.workspace) : undefined;
          return (
            actions?.renameVariableLabel?.() ?? say("Rename variable…", "Renommer la variable…")
          );
        },
        weight: 5,
        preconditionFn: (scope) => {
          const block = scope.block;
          const actions = block ? workspaceActions.get(block.workspace) : undefined;
          if (!block || !actions?.onRenameVariable || !variableOfBlock(block)) {
            return "hidden";
          }
          return "enabled";
        },
        callback: (scope) => {
          const block = scope.block;
          const variable = block ? variableOfBlock(block) : null;
          if (block && variable) {
            workspaceActions
              .get(block.workspace)
              ?.onRenameVariable?.(variable.scope, variable.name);
          }
        },
      });
    }
  }

  return () => {
    workspaceActions.delete(workspace);
  };
}
