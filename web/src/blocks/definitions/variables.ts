import { VARIABLE_EXTENSION, SCOPES } from "./shared.ts";

/** Saved and local variables. */
export const variableBlocks = [
  {
    type: "variable_get",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
    ],
    extensions: [VARIABLE_EXTENSION],
    tooltip: "A variable's value. Member and server variables are saved between runs.",
  },
  {
    type: "variable_default",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
      { type: "input_value", name: "FALLBACK" },
    ],
    inputsInline: true,
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Uses the fallback only when this variable was never set. Stored null remains null.",
  },
  {
    type: "variable_keys",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "PREFIX", text: "ticket_" },
    ],
    tooltip:
      "Returns up to 100 stored key names in alphabetical order. Use an empty prefix to list every key in this scope.",
  },
  {
    type: "stored_variable",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "input_value", name: "NAME" },
    ],
    tooltip:
      "Reads a persistent value with a computed key name. The name must resolve to 1–32 lowercase letters, digits, or _.",
  },
  {
    type: "score_get",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "xp" },
      { type: "input_value", name: "PARTICIPANT" },
    ],
    inputsInline: true,
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Returns a participant's stored score, or 0 when that participant is not ranked yet.",
  },
  {
    type: "scoreboard",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "xp" },
      { type: "field_number", name: "LIMIT", value: 10, min: 1, max: 100, precision: 1 },
    ],
    inputsInline: true,
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Returns a list of {id, score, rank}, sorted by score descending then ID. Read fields with JSON path or for each.",
  },
  {
    type: "variable_set",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
      { type: "input_value", name: "VALUE" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Member and server variables are saved between runs.",
  },
  {
    type: "stored_variable_set",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "NAME" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Stores a persistent value with a computed key name. The name must resolve to 1–32 lowercase letters, digits, or _.",
  },
  {
    type: "variable_set_ttl",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "verification_code" },
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "TTL" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Stores a persistent value that expires automatically. The duration must be between 1 second and 30 days.",
  },
  {
    type: "variable_change",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
      { type: "input_value", name: "BY" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Adds a number to the variable, which starts at 0.",
  },
  {
    type: "variable_compare_and_set",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "count" },
      { type: "input_value", name: "EXPECTED" },
      { type: "input_value", name: "VALUE" },
      { type: "field_input", name: "RESULT_VAR", text: "updated" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Compare-and-set is serialized with every persistent write for this bot. It writes only when the current value exactly matches, then stores true or false in the local result.",
  },
  {
    type: "variable_delete",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Removes a saved value atomically. A local value is removed during this run.",
  },
  {
    type: "variable_list_append",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "items" },
      { type: "input_value", name: "ITEM" },
      { type: "field_checkbox", name: "UNIQUE", checked: true },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Updates a stored list in the same transaction as the run.",
  },
  {
    type: "variable_list_remove",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "items" },
      { type: "input_value", name: "ITEM" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Removes every exactly matching item from a stored list.",
  },
  {
    type: "variable_object_set",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "profile" },
      { type: "input_value", name: "KEY" },
      { type: "input_value", name: "VALUE" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Creates or updates one object field in the same transaction as the run.",
  },
  {
    type: "storage_transaction",
    args0: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Commits every enclosed storage mutation together. If one fails, its writes roll back. Discord and wait actions are intentionally not allowed inside.",
  },
  {
    type: "mutex_acquire",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "counting" },
      { type: "input_value", name: "TTL" },
      { type: "field_input", name: "RESULT_VAR", text: "lock_token" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Creates a short lease only if the mutex is free. The local token is null when busy; pass the returned token to release it. Leases expire after at most 5 minutes.",
  },
  {
    type: "mutex_release",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "counting" },
      { type: "input_value", name: "TOKEN" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Releases the lease only when its token still matches; an expired or foreign lease is never removed.",
  },
  {
    type: "score_set",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "xp" },
      { type: "input_value", name: "PARTICIPANT" },
      { type: "input_value", name: "SCORE" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Sets one persistent participant score. The scoreboard value is an object and is updated atomically with the run.",
  },
  {
    type: "score_change",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "xp" },
      { type: "input_value", name: "PARTICIPANT" },
      { type: "input_value", name: "BY" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Adds to one persistent participant score. Missing scores start at zero.",
  },
];
