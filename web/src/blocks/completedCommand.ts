/** The command block whose option an "autocomplete" trigger suggests choices for. */
import type * as Blockly from "blockly";

const PATH = ["COMMAND", "GROUP", "SUBCOMMAND"] as const;

export function completedCommand(trigger: Blockly.Block): Blockly.Block | undefined {
  const field = (block: Blockly.Block, name: string) =>
    String(block.getFieldValue(name) ?? "").trim();
  const isCommand = !field(trigger, "GROUP") && !field(trigger, "SUBCOMMAND");
  return isCommand
    ? trigger.workspace
        .getBlocksByType("slash_command")
        .find((command) => field(command, "NAME") === field(trigger, "COMMAND"))
    : trigger.workspace
        .getBlocksByType("slash_subcommand")
        .find((command) => PATH.every((name) => field(command, name) === field(trigger, name)));
}
