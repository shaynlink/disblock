import type { Statement } from "../types.ts";
import type { StatementNode } from "./generate.ts";

/** Whether a field is a list of statements, or a list of entries that hold one, such as `cases`. */
type HoldsStatements<Field> = Field extends Statement[]
  ? true
  : Field extends (infer Entry)[]
    ? Entry extends object
      ? true extends {
          [Key in keyof Entry]-?: Entry[Key] extends Statement[] ? true : false;
        }[keyof Entry]
        ? true
        : false
      : false
    : false;

type ContainerType<Candidate extends Statement = Statement> = Candidate extends Statement
  ? true extends { [Key in keyof Candidate]-?: HoldsStatements<Candidate[Key]> }[keyof Candidate]
    ? Candidate["type"]
    : never
  : never;

/**
 * The lists of statements a statement holds directly, one per branch. A new
 * container left out of the switch does not type check.
 */
export function nestedStatements(statement: Statement): readonly Statement[][] {
  switch (statement.type) {
    case "if":
    case "confirm":
      return [statement.then, statement.else];
    case "try_catch":
      return [statement.try, statement.catch];
    case "switch":
      return [...statement.cases.map((entry) => entry.then), statement.default];
    case "repeat":
    case "while":
    case "for_each":
    case "for_each_value":
      return [statement.do];
    case "cooldown":
      return [statement.on_cooldown];
    case "transaction":
    case "measure_duration":
    case "sample":
    case "parallel":
    case "retry":
    case "action_timeout":
      return [statement.actions];
    default:
      statement.type satisfies Exclude<Statement["type"], ContainerType>;
      return [];
  }
}

export interface StatementBranch {
  actions: Statement[];
  /** The block of each action, when the program comes from a workspace. */
  nodes: StatementNode[] | undefined;
}

/** The branches of a statement, in the order of `nestedStatements`, with their blocks. */
export function statementBranches(
  statement: Statement,
  node: StatementNode | undefined,
): StatementBranch[] {
  const blocks =
    statement.type === "switch"
      ? [...statement.cases.map((_, index) => node?.cases?.[index]), node?.else]
      : [node?.then, node?.else];
  return nestedStatements(statement).map((actions, branch) => ({ actions, nodes: blocks[branch] }));
}
