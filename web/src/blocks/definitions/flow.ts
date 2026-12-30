import {
  NAME_EXTENSION,
  VARIABLE_EXTENSION,
  SCOPES,
  HTTP_METHODS,
  DISCORD_READ_KINDS,
} from "./shared.ts";

/** Subflows, waits, errors and editor-only blocks. */
export const flowBlocks = [
  {
    type: "flow_wait",
    args0: [{ type: "field_number", name: "SECONDS", value: 5, min: 1, max: 300, precision: 1 }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Up to 300 seconds, and 10 minutes for a whole run.",
  },
  {
    type: "flow_wait_until",
    args0: [{ type: "input_value", name: "TIMESTAMP" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Waits until an exact timestamp (up to 300 seconds ahead). Use a dynamic task for durable long waits.",
  },
  {
    type: "flow_debug_log",
    args0: [{ type: "field_input", name: "MESSAGE", text: "Reached this step" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Writes a message to the bot runtime log without posting it to Discord. Server variables are redacted.",
  },
  {
    type: "flow_trace_branch",
    args0: [{ type: "field_input", name: "LABEL", text: "allowed" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Marks the current path in the low-volume runtime trace log without posting it to Discord. Server variables are redacted.",
  },
  {
    type: "flow_measure_duration",
    args0: [{ type: "field_input", name: "LABEL", text: "external_call" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Measures the real elapsed time of the nested external actions and writes it to the runtime log.",
  },
  {
    type: "flow_increment_metric",
    args0: [
      { type: "field_input", name: "NAME", text: "orders_processed" },
      { type: "input_value", name: "BY" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Atomically increments a persistent counter for this bot. Metric names use lowercase letters, numbers, and _.",
  },
  {
    type: "flow_sample",
    args0: [{ type: "field_number", name: "RATE", value: 10, min: 1, max: 100, precision: 1 }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Runs nested actions only for the chosen percentage of matching executions.",
  },
  {
    type: "flow_notify_owner",
    args0: [{ type: "field_input", name: "MESSAGE", text: "Flow failed: {var:error}" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Sends the bot owner a DM. Place it in a try/catch recovery branch to notify on errors.",
  },
  {
    type: "flow_repeat",
    args0: [
      { type: "input_value", name: "COUNT" },
      { type: "field_input", name: "INDEX_VAR", text: "i" },
    ],
    args1: [{ type: "input_statement", name: "DO", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Repeats actions up to 25 times, optionally saving the 1-based counter into a local variable.",
  },
  {
    type: "flow_while",
    args0: [
      { type: "input_value", name: "CONDITION", check: "Boolean" },
      { type: "field_number", name: "MAX_TURNS", value: 25, min: 1, max: 25, precision: 1 },
    ],
    args1: [{ type: "input_statement", name: "DO", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Repeats actions while the condition is true, checked before each turn. The run fails when it is still true after the last allowed turn (25 at most). Answers to HTTP requests and Discord reads cannot be used in the condition.",
  },
  {
    type: "flow_for_each",
    args0: [
      { type: "field_input", name: "ITEM_VAR", text: "item" },
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
    ],
    args1: [{ type: "input_statement", name: "DO", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Iterates over up to 25 trimmed non-empty items in a separated text list.",
  },
  {
    type: "flow_for_each_value",
    args0: [
      { type: "field_input", name: "ITEM_VAR", text: "item" },
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "INDEX_VAR", text: "index" },
    ],
    args1: [{ type: "input_statement", name: "DO", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Iterates over up to 25 list values without converting them to text. The optional index starts at 0.",
  },
  {
    type: "flow_break",
    previousStatement: "action",
    tooltip: "Exits the current loop early.",
  },
  {
    type: "flow_continue",
    previousStatement: "action",
    tooltip: "Skips the rest of the current loop pass and moves to the next iteration.",
  },
  {
    type: "flow_cooldown",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "daily" },
      { type: "input_value", name: "SECONDS" },
    ],
    args1: [{ type: "input_statement", name: "ON_COOLDOWN", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Rate-limits runs using {scope} cooldown state (persists for member/server). Use {cooldown.remaining} and {cooldown.until} inside the active branch.",
  },
  {
    type: "flow_throttle",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "api" },
      { type: "input_value", name: "SECONDS" },
    ],
    args1: [{ type: "input_statement", name: "ON_COOLDOWN", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Like a cooldown: stores the next allowed time in the selected persistent scope; the “too soon” branch runs until then.",
  },
  {
    type: "flow_parallel",
    args0: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Runs 2 to 4 independent HTTP, metric, owner-notification, or log actions together. Branch results and created resources are intentionally unavailable afterwards.",
  },
  {
    type: "flow_retry",
    args0: [
      { type: "field_number", name: "ATTEMPTS", value: 3, min: 1, max: 5, precision: 1 },
      { type: "field_number", name: "BACKOFF", value: 1, min: 1, max: 60, precision: 1 },
    ],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Retries exactly one HTTP GET request, Discord read, or typing indicator. Mutating requests and Discord actions are rejected to prevent duplicate side effects.",
  },
  {
    type: "flow_action_timeout",
    args0: [{ type: "field_number", name: "SECONDS", value: 10, min: 1, max: 30, precision: 1 }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Bounds exactly one HTTP GET request, Discord read, or typing indicator. A timeout cancels that attempt and can be caught with try/catch.",
  },
  {
    type: "flow_debounce",
    args0: [
      {
        type: "field_dropdown",
        name: "SCOPE",
        options: SCOPES.filter(([, scope]) => scope !== "local"),
      },
      { type: "field_input", name: "NAME", text: "typing" },
      { type: "input_value", name: "SECONDS" },
      { type: "field_input", name: "EVENT", text: "after_typing" },
      { type: "input_value", name: "PAYLOAD" },
    ],
    inputsInline: true,
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Cancels and replaces a durable delayed custom event for this scoped key. Define the named custom-event handler separately; include IDs in its payload when the handler needs Discord context.",
  },
  {
    type: "flow_http_request",
    args0: [
      { type: "field_dropdown", name: "METHOD", options: HTTP_METHODS },
      { type: "field_input", name: "URL", text: "https://api.example.com/data" },
    ],
    args1: [
      {
        type: "field_multiline_text",
        name: "QUERY",
        text: "",
        maxLength: 6000,
      },
    ],
    args2: [
      {
        type: "field_multiline_text",
        name: "HEADERS",
        text: "",
        maxLength: 2000,
      },
    ],
    args3: [
      {
        type: "field_multiline_text",
        name: "BODY",
        text: "",
        maxLength: 4000,
      },
    ],
    args4: [
      {
        type: "field_dropdown",
        name: "AUTH",
        options: [
          ["none", "none"],
          ["Bearer", "bearer"],
          ["Basic", "basic"],
        ],
      },
      { type: "field_input", name: "AUTH_VALUE", text: "" },
    ],
    args5: [
      { type: "field_number", name: "TIMEOUT", value: 5, min: 1, max: 30, precision: 1 },
      { type: "field_number", name: "RETRY_ATTEMPTS", value: 1, min: 1, max: 5, precision: 1 },
      { type: "field_number", name: "RETRY_BACKOFF", value: 1, min: 1, max: 60, precision: 1 },
    ],
    args6: [
      { type: "field_input", name: "PAGE_PARAMETER", text: "" },
      { type: "field_number", name: "PAGE_START", value: 1, precision: 1 },
      { type: "field_number", name: "PAGE_MAX", value: 1, min: 1, max: 10, precision: 1 },
      { type: "field_checkbox", name: "PAGE_STOP_EMPTY", checked: true },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Calls an external HTTPS API (max 3 actions per run). Retries only transient transport, 429, and 5xx failures. Enter a page parameter to collect numbered JSON pages as {http.json.0}, {http.json.1}, etc.; authorization and cookie headers are never exposed.",
  },
  {
    type: "flow_http_json_request",
    args0: [
      { type: "field_dropdown", name: "METHOD", options: HTTP_METHODS },
      { type: "field_input", name: "URL", text: "https://api.example.com/data" },
    ],
    args1: [{ type: "input_value", name: "JSON" }],
    args2: [{ type: "field_multiline_text", name: "QUERY", text: "", maxLength: 6000 }],
    args3: [{ type: "field_multiline_text", name: "HEADERS", text: "", maxLength: 2000 }],
    args4: [
      {
        type: "field_dropdown",
        name: "AUTH",
        options: [
          ["none", "none"],
          ["Bearer", "bearer"],
          ["Basic", "basic"],
        ],
      },
      { type: "field_input", name: "AUTH_VALUE", text: "" },
    ],
    args5: [
      { type: "field_number", name: "TIMEOUT", value: 5, min: 1, max: 30, precision: 1 },
      { type: "field_number", name: "RETRY_ATTEMPTS", value: 1, min: 1, max: 5, precision: 1 },
      { type: "field_number", name: "RETRY_BACKOFF", value: 1, min: 1, max: 60, precision: 1 },
    ],
    args6: [
      { type: "field_input", name: "PAGE_PARAMETER", text: "" },
      { type: "field_number", name: "PAGE_START", value: 1, precision: 1 },
      { type: "field_number", name: "PAGE_MAX", value: 1, min: 1, max: 10, precision: 1 },
      { type: "field_checkbox", name: "PAGE_STOP_EMPTY", checked: true },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Sends a object, list, or value as JSON. Content-Type is application/json unless you explicitly provide a Content-Type header. Retry, timeout, and pagination use the same bounded settings as the HTTP block.",
  },
  {
    type: "flow_discord_read",
    args0: [
      { type: "field_dropdown", name: "KIND", options: DISCORD_READ_KINDS },
      { type: "field_input", name: "IDENTIFIER", text: "" },
      { type: "field_input", name: "AUXILIARY_ID", text: "" },
      { type: "field_number", name: "ATTACHMENT_INDEX", value: 0, min: 0, max: 99, precision: 1 },
      { type: "field_number", name: "LIMIT", value: 25, min: 1, max: 100, precision: 1 },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Reads a Discord REST resource. For messages, attachments, and permission checks, auxiliary ID is the channel ID; for role hierarchy it is the second role. Attachment index starts at zero. Use the next action with {discord.read.json.PATH}, {discord.read.count}, or {discord.read.found}.",
  },
  {
    type: "flow_webhook_response",
    args0: [{ type: "field_number", name: "STATUS", value: 200, min: 200, max: 599, precision: 1 }],
    args1: [{ type: "field_multiline_text", name: "HEADERS", text: "", maxLength: 2000 }],
    args2: [{ type: "field_multiline_text", name: "BODY", text: "", maxLength: 4000 }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Sends a custom HTTP status, headers, and text body back to the incoming webhook caller.",
  },
  {
    type: "flow_webhook_json_response",
    args0: [
      { type: "field_number", name: "STATUS", value: 200, min: 200, max: 599, precision: 1 },
      { type: "input_value", name: "JSON" },
    ],
    args1: [{ type: "field_multiline_text", name: "HEADERS", text: "", maxLength: 2000 }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Sends a custom HTTP status, headers, and serialized JSON value back to the incoming webhook caller.",
  },
  {
    type: "flow_assert",
    args0: [
      { type: "input_value", name: "CONDITION", check: "Boolean" },
      { type: "input_value", name: "MESSAGE" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Stops the current run with this message when the condition is false.",
  },
  {
    type: "flow_throw",
    args0: [{ type: "input_value", name: "MESSAGE" }],
    previousStatement: "action",
    tooltip: "Stops the current run immediately with this error message.",
  },
  {
    type: "flow_try_catch",
    args0: [{ type: "input_statement", name: "TRY", check: "action" }],
    args1: [
      { type: "field_input", name: "ERROR_VAR", text: "error" },
      { type: "input_statement", name: "CATCH", check: "action" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Runs the catch actions when a protected action fails. The error text is stored locally.",
  },
  {
    type: "flow_stop",
    previousStatement: "action",
    tooltip: "Ends this trigger's run here.",
  },
  {
    type: "suggest_choices",
    args0: [{ type: "input_value", name: "LIST" }],
    args1: [{ type: "field_checkbox", name: "ONLY_MATCHING", checked: true }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Offers these choices under the option someone is typing in, at most 25 in all. Takes a list, or a text such as “sword, shield”. An item that is an object shows its “name” and sends its “value”. Goes under “when someone types in an option”.",
  },
  {
    type: "flow_return",
    args0: [{ type: "input_value", name: "VALUE" }],
    previousStatement: "action",
    tooltip:
      "Ends the current subflow. Its optional value becomes the caller's local variable result.",
  },
  {
    type: "subflow_def",
    args0: [
      { type: "field_input", name: "NAME", text: "helper" },
      { type: "field_input", name: "PARAMETERS", text: "" },
    ],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    extensions: [NAME_EXTENSION],
    tooltip:
      "Defines a reusable subflow. List up to three local parameter names separated by commas.",
  },
  {
    type: "subflow_call",
    args0: [{ type: "field_input", name: "NAME", text: "helper" }],
    args1: [
      { type: "input_value", name: "ARG1" },
      { type: "input_value", name: "ARG2" },
      { type: "input_value", name: "ARG3" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [NAME_EXTENSION],
    tooltip: "Runs a subflow with up to three arguments. Arguments are isolated local values.",
  },
  {
    type: "rss_subscription",
    args0: [
      { type: "field_input", name: "URL", text: "https://disblock.org/blog/changelog/rss.xml" },
    ],
    args1: [{ type: "field_checkbox", name: "ENABLED", checked: true }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Enable or pause a feed declared by a new RSS item trigger. Resuming skips entries published during the pause.",
  },
  {
    type: "rss_read",
    args0: [
      { type: "field_input", name: "URL", text: "https://disblock.org/blog/changelog/rss.xml" },
    ],
    args1: [{ type: "field_input", name: "NAME", text: "feed_loaded" }],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [NAME_EXTENSION],
    tooltip:
      "Read an HTTPS RSS or Atom feed and send its object to a custom event. Read items.0.title from the event payload for the first title.",
  },
  {
    type: "websub_publish",
    args0: [{ type: "field_input", name: "URL", text: "https://example.org/feed.xml" }],
    args1: [{ type: "field_input", name: "HUB", text: "https://pubsubhubbub.appspot.com/" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Ask a WebSub hub to fetch your public feed URL after publishing a change.",
  },
  {
    type: "emit_custom_event",
    args0: [
      { type: "field_input", name: "NAME", text: "member_verified" },
      { type: "input_value", name: "PAYLOAD" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [NAME_EXTENSION],
    tooltip:
      "Runs every matching custom-event handler synchronously. The payload can be an object, list, or primitive.",
  },
  {
    type: "flow_schedule_task",
    args0: [
      { type: "field_input", name: "NAME", text: "send_reminder" },
      { type: "input_value", name: "TIMESTAMP" },
      { type: "input_value", name: "PAYLOAD" },
    ],
    args1: [
      {
        type: "field_dropdown",
        name: "RESULT_SCOPE",
        options: SCOPES.filter(([, value]) => value !== "local"),
      },
      { type: "field_input", name: "RESULT_NAME", text: "reminder_task" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [NAME_EXTENSION],
    tooltip:
      "Stores a durable one-shot task and saves its UUID in the selected persistent variable. The named custom-event handler receives the payload after restarts too.",
  },
  {
    type: "flow_cancel_task",
    args0: [{ type: "input_value", name: "TASK_ID" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Cancels a pending dynamic task by UUID. Use the ID of the task just created to cancel one scheduled earlier in the same flow.",
  },
  {
    type: "editor_comment",
    args0: [
      { type: "field_multiline_text", name: "TEXT", text: "Explain this step", maxLength: 500 },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "A saved editor note. Comments are never sent to the bot runtime.",
  },
  {
    type: "editor_region",
    args0: [{ type: "field_input", name: "NAME", text: "Preparation" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Groups related editor blocks. Collapse the region from its context menu; it is flattened before your bot runs.",
  },
];
