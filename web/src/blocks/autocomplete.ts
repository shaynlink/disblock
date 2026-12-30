/** The suggestions of a command option: the option they are for, and what may compute them. */
import type { CommandOption, Program, Statement, Trigger } from "../types.ts";

export type AutocompleteTrigger = Extract<Trigger, { type: "autocomplete" }>;

/** The command of the option, such as `/shop buy`. */
export function autocompleteCommand({
  command,
  group,
  subcommand,
}: Pick<AutocompleteTrigger, "command" | "group" | "subcommand">): string {
  return `/${[command, group, subcommand].filter(Boolean).join(" ")}`;
}

/** The trigger's name in the activity log. */
export function autocompleteLabel(trigger: AutocompleteTrigger): string {
  return `suggestions for "${trigger.option}" of ${autocompleteCommand(trigger)}`;
}

/** The options of the command a trigger belongs to, or null when no command matches. */
export function commandOptions(
  handlers: Program["handlers"],
  trigger: Trigger,
): CommandOption[] | null {
  switch (trigger.type) {
    case "slash_command":
    case "slash_subcommand":
      return trigger.options;
    case "autocomplete": {
      const wanted = trigger;
      for (const { trigger: found } of handlers) {
        if (
          found.type === "slash_command" &&
          found.name === wanted.command &&
          !wanted.group &&
          !wanted.subcommand
        ) {
          return found.options;
        }
        if (
          found.type === "slash_subcommand" &&
          found.command === wanted.command &&
          (found.group ?? "") === (wanted.group ?? "") &&
          found.subcommand === wanted.subcommand
        ) {
          return found.options;
        }
      }
      return null;
    }
    default:
      return null;
  }
}

const LOCAL_WRITES: ReadonlySet<Statement["type"]> = new Set<Statement["type"]>([
  "set_variable",
  "change_variable",
  "delete_variable",
  "append_variable_list",
  "remove_variable_list",
  "set_variable_object_field",
]);

const READ_ONLY: ReadonlySet<Statement["type"]> = new Set<Statement["type"]>([
  "if",
  "switch",
  "try_catch",
  "assert",
  "throw",
  "repeat",
  "while",
  "for_each",
  "for_each_value",
  "break",
  "continue",
  "call_subflow",
  "return",
  "stop",
  "suggest",
]);

/** Whether an action only reads: Discord asks for suggestions at each keystroke. */
export function isAllowedInSuggestions(statement: Statement): boolean {
  return (
    READ_ONLY.has(statement.type) ||
    (LOCAL_WRITES.has(statement.type) && "scope" in statement && statement.scope === "local")
  );
}
