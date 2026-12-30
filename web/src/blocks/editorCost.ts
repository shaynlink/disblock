import type { Program, Statement } from "../types.ts";

export interface EditorCostEstimate {
  httpRequests: number;
  discordRequests: number;
  delayedActions: number;
}

const HTTP_LIMIT_PER_RUN = 3;

const NO_DISCORD_REQUEST = new Set<Statement["type"]>([
  "debug_log",
  "trace_branch",
  "measure_duration",
  "increment_metric",
  "sample",
  "notify_owner",
  "if",
  "assert",
  "throw",
  "try_catch",
  "switch",
  "set_variable",
  "set_stored_variable",
  "set_variable_ttl",
  "change_variable",
  "compare_and_set_variable",
  "delete_variable",
  "append_variable_list",
  "remove_variable_list",
  "set_variable_object_field",
  "transaction",
  "acquire_mutex",
  "release_mutex",
  "set_score",
  "change_score",
  "warn_member",
  "remove_warning",
  "clear_warnings",
  "rss_subscription",
  "schedule_task",
  "cancel_task",
  "wait",
  "wait_until",
  "call_subflow",
  "emit_custom_event",
  "return",
  "stop",
  "suggest",
  "repeat",
  "while",
  "for_each",
  "for_each_value",
  "break",
  "continue",
  "cooldown",
  "parallel",
  "retry",
  "action_timeout",
  "debounce",
  "webhook_response",
]);

function visit(statements: readonly Statement[], estimate: EditorCostEstimate): void {
  for (const statement of statements) {
    if (
      statement.type === "http_request" ||
      statement.type === "rss_read" ||
      statement.type === "websub_publish"
    ) {
      estimate.httpRequests += 1;
      continue;
    }
    if (!NO_DISCORD_REQUEST.has(statement.type)) {
      estimate.discordRequests += 1;
    }
    switch (statement.type) {
      case "if":
      case "confirm":
        visit(statement.then, estimate);
        visit(statement.else, estimate);
        break;
      case "try_catch":
        visit(statement.try, estimate);
        visit(statement.catch, estimate);
        break;
      case "switch":
        statement.cases.forEach((entry) => visit(entry.then, estimate));
        visit(statement.default, estimate);
        break;
      case "repeat":
      case "while":
      case "for_each":
      case "for_each_value":
        visit(statement.do, estimate);
        break;
      case "cooldown":
        visit(statement.on_cooldown, estimate);
        break;
      case "transaction":
      case "measure_duration":
      case "sample":
      case "parallel":
      case "retry":
      case "action_timeout":
        visit(statement.actions, estimate);
        break;
    }
    if (
      statement.type === "wait" ||
      statement.type === "wait_until" ||
      statement.type === "debounce"
    ) {
      estimate.delayedActions += 1;
    }
  }
}

/** A conservative, static count. Loop bodies count once because their runtime size is dynamic. */
export function estimateEditorCost(program: Program | null): EditorCostEstimate {
  const estimate: EditorCostEstimate = { httpRequests: 0, discordRequests: 0, delayedActions: 0 };
  if (!program) return estimate;
  program.handlers.forEach((handler) => visit(handler.actions, estimate));
  program.subflows?.forEach((subflow) => visit(subflow.actions, estimate));
  return estimate;
}

export function costLabelForBlock(type: string): string | null {
  if (
    type === "rss_read" ||
    type === "websub_publish" ||
    type === "flow_http_request" ||
    type === "flow_http_json_request"
  ) {
    return `1 HTTP request · maximum ${HTTP_LIMIT_PER_RUN} per run`;
  }
  if (type === "flow_discord_read") return "1 Discord API read";
  if (
    /^(send_|reply|edit_|delete_|react|create_|update_|remove_|kick|ban|timeout|unban|defer_)/.test(
      type,
    )
  ) {
    return "Usually 1 Discord API request";
  }
  return null;
}

export const EDITOR_HTTP_LIMIT_PER_RUN = HTTP_LIMIT_PER_RUN;
