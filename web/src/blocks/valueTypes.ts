/**
 * The type of every value block and value slot, in one table. Definitions take their
 * connection checks from it, the palette its default fields, and validation its warnings.
 *
 * Programs stay dynamically typed, as the server runs them: these types guide what fits where
 * in the editor, the way Scratch's block shapes do.
 */

import { collectionSlotType } from "./collectionSlots.ts";

/** The names Blockly's connection checks use. */
export const VALUE_TYPES = ["String", "Number", "Boolean", "Array", "Object"] as const;
export type ValueType = (typeof VALUE_TYPES)[number];

/**
 * What a slot takes. `Any` slots start with a field to type in; `Optional` ones, which may stay
 * empty, do not.
 */
export type SlotType = ValueType | "Any" | "Optional";

interface ValueSignature {
  /** The type the block reports; null when it depends on the program (an option, a variable…). */
  output?: ValueType | null;
  slots?: Readonly<Record<string, SlotType>>;
}

const text = "String";
const number = "Number";
const boolean = "Boolean";
const list = "Array";
const object = "Object";
const any = "Any";
const optional = "Optional";

const day = { YEAR: number, MONTH: number, DAY: number } as const;
const time = { HOUR: number, MINUTE: number, SECOND: number } as const;
const bounds = { MIN: number, MAX: number } as const;

export const VALUE_SIGNATURES: Readonly<Record<string, ValueSignature>> = {
  // Logic
  logic_if: { slots: { CONDITION: boolean } },
  logic_if_only: { slots: { CONDITION: boolean } },
  logic_if_elseif: { slots: { COND1: boolean, COND2: boolean } },
  logic_switch_three: { slots: { VALUE: any } },
  logic_ternary: { output: null, slots: { CONDITION: boolean, WHEN_TRUE: any, WHEN_FALSE: any } },
  logic_is_empty: { output: boolean, slots: { VALUE: any } },
  logic_is_defined: { output: boolean, slots: { VALUE: any } },
  logic_same_type: { output: boolean, slots: { LEFT: any, RIGHT: any } },
  logic_var_exists: { output: boolean },
  logic_list_contains: { output: boolean, slots: { LIST: text, ITEM: text } },
  logic_list_contains_value: { output: boolean, slots: { LIST: list, ITEM: any } },
  logic_object_has_key: { output: boolean, slots: { OBJECT: object, KEY: text } },
  logic_compare: { output: boolean, slots: { LEFT: any, RIGHT: any } },
  logic_regex_matches: { output: boolean, slots: { TEXT: text, PATTERN: text } },
  logic_regex_is_valid: { output: boolean, slots: { PATTERN: text } },
  logic_operation: { output: boolean, slots: { LEFT: boolean, RIGHT: boolean } },
  logic_not: { output: boolean, slots: { VALUE: boolean } },
  logic_xor: { output: boolean, slots: { LEFT: boolean, RIGHT: boolean } },
  logic_boolean: { output: boolean },
  logic_number_test: { output: boolean, slots: { VALUE: any } },
  logic_between: { output: boolean, slots: { VALUE: number, ...bounds } },
  logic_is_discord_id: { output: boolean, slots: { VALUE: text } },
  logic_is_email: { output: boolean, slots: { VALUE: text } },
  logic_is_url: { output: boolean, slots: { VALUE: text } },
  value_parse_boolean: { output: boolean, slots: { VALUE: any } },

  // Discord info
  has_role: { output: boolean },
  logic_has_any_role: { output: boolean, slots: { ROLES: list } },
  logic_has_all_roles: { output: boolean, slots: { ROLES: list } },
  has_permission: { output: boolean },
  logic_member_is_timed_out: { output: boolean },
  logic_current_user_is_bot: { output: boolean },
  logic_current_channel_is_nsfw: { output: boolean },
  value_user_account_age: { output: number },
  value_member_join_age: { output: number },
  value_option: { output: null },
  value_selected: { output: text },
  value_modal_field: { output: text },
  value_member_roles: { output: list },
  warning_count: { output: number },
  warning_list: { output: list },
  value_message_attachment_urls: { output: list },
  value_message_embeds: { output: list },
  value_current_context: { output: null },
  value_target: { output: text },
  value_discord_mention: { output: text, slots: { ID: text } },
  value_message_link: {
    output: text,
    slots: { GUILD_ID: text, CHANNEL_ID: text, MESSAGE_ID: text },
  },

  // Text
  value_text: { output: text },
  value_generate_uuid: { output: text },
  value_text_op: { output: null, slots: { VALUE: text } },
  value_text_replace: { output: text, slots: { TEXT: text, FROM: text, TO: text } },
  value_text_replace_first: { output: text, slots: { TEXT: text, FROM: text, TO: text } },
  value_text_replace_many: { output: text, slots: { TEXT: text } },
  value_html_to_markdown: { output: text, slots: { VALUE: text } },
  value_markdown_to_html: { output: text, slots: { VALUE: text } },
  value_strip_html: { output: text, slots: { VALUE: text } },
  value_decode_html: { output: text, slots: { VALUE: text } },
  value_escape_html: { output: text, slots: { VALUE: text } },
  value_slug: { output: text, slots: { VALUE: text } },
  value_remove_accents: { output: text, slots: { VALUE: text } },
  value_text_case: { output: text, slots: { VALUE: text } },
  value_text_hash: { output: text, slots: { VALUE: text } },
  value_text_hmac: { output: text, slots: { VALUE: text, KEY: text } },
  value_text_between: { output: text, slots: { TEXT: text, START: text, END: text } },
  value_url_part: { output: text, slots: { VALUE: text } },
  value_url_parameter: { output: text, slots: { VALUE: text, NAME: text } },
  value_text_encode: { output: text, slots: { VALUE: text } },
  value_text_decode: { output: text, slots: { VALUE: text } },
  value_text_substring: { output: text, slots: { TEXT: text, START: number, LENGTH: number } },
  value_text_char_at: { output: text, slots: { TEXT: text, INDEX: number } },
  value_text_index_of: { output: number, slots: { SEARCH: text, TEXT: text } },
  value_text_truncate: { output: text, slots: { TEXT: text, LENGTH: number } },
  value_text_pad: { output: text, slots: { TEXT: text, LENGTH: number, FILL: text } },
  value_text_repeat: { output: text, slots: { TEXT: text, COUNT: number } },
  value_concat: { output: text, slots: { LEFT: text, RIGHT: text } },
  value_coalesce: { output: null, slots: { VALUE: any, FALLBACK: any } },
  value_length_of: { output: number, slots: { VALUE: any } },
  value_regex_find_first: { output: text, slots: { PATTERN: text, TEXT: text } },
  value_regex_find_all: { output: list, slots: { PATTERN: text, TEXT: text } },
  value_regex_replace: { output: text, slots: { TEXT: text, PATTERN: text, REPLACEMENT: text } },
  value_regex_named_group: { output: text, slots: { GROUP: text, TEXT: text, PATTERN: text } },

  // Numbers
  value_number: { output: number },
  value_decimal: { output: number },
  value_random: { output: number, slots: bounds },
  value_random_decimal: { output: number, slots: bounds },
  value_math: { output: number, slots: { LEFT: number, RIGHT: number } },
  value_number_unary: { output: number, slots: { VALUE: number } },
  value_number_binary: { output: number, slots: { LEFT: number, RIGHT: number } },
  value_clamp: { output: number, slots: { VALUE: number, ...bounds } },
  value_map_range: {
    output: number,
    slots: { VALUE: number, FROM_MIN: number, FROM_MAX: number, TO_MIN: number, TO_MAX: number },
  },
  value_parse_number: { output: number, slots: { VALUE: any } },
  value_number_base: { output: text, slots: { VALUE: any, FROM: number, TO: number } },
  value_format_number: { output: text, slots: { VALUE: number, DECIMALS: number } },

  // Dates, which are numbers: Unix timestamps in seconds
  value_date_now: { output: number },
  value_date_parse_iso: { output: number, slots: { VALUE: text } },
  value_date_from_parts: { output: number, slots: { ...day, ...time } },
  value_date_from_parts_timezone: { output: number, slots: { ...day, ...time, TIMEZONE: text } },
  value_date_add: { output: number, slots: { AMOUNT: number, TIMESTAMP: number } },
  value_date_difference: { output: number, slots: { FROM: number, TO: number } },
  value_date_part: { output: number, slots: { TIMESTAMP: number } },
  value_date_part_timezone: { output: number, slots: { TIMESTAMP: number, TIMEZONE: text } },
  value_date_format: { output: text, slots: { TIMESTAMP: number } },
  value_date_format_offset: { output: text, slots: { TIMESTAMP: number, OFFSET: number } },
  value_date_format_timezone: { output: text, slots: { TIMESTAMP: number, TIMEZONE: text } },
  value_date_boundary: { output: number, slots: { TIMESTAMP: number } },
  value_date_boundary_timezone: { output: number, slots: { TIMESTAMP: number, TIMEZONE: text } },
  value_discord_timestamp: { output: text, slots: { OFFSET: number } },
  value_discord_timestamp_at: { output: text, slots: { TIMESTAMP: number } },

  // Lists
  value_empty_list: { output: list },
  value_list_of: { output: list },
  value_random_choice: { output: text },
  value_random_choice_weighted: { output: null, slots: { ITEMS: list, WEIGHTS: list } },
  value_list_length: { output: number, slots: { LIST: text } },
  value_list_get: { output: text, slots: { INDEX: number, LIST: text } },
  value_list_append: { output: text, slots: { ITEM: text, LIST: text } },
  value_list_remove: { output: text, slots: { ITEM: text, LIST: text } },
  value_list_split: { output: list, slots: { TEXT: text } },
  value_list_join: { output: text, slots: { LIST: list } },
  value_csv_parse: { output: list, slots: { VALUE: text } },
  value_csv_stringify: { output: text, slots: { LIST: list } },
  value_list_first: { output: null, slots: { LIST: list } },
  value_list_last: { output: null, slots: { LIST: list } },
  value_list_slice: { output: list, slots: { LIST: list, START: number, LENGTH: number } },
  value_list_reverse: { output: list, slots: { LIST: list } },
  value_list_sort: { output: list, slots: { LIST: list } },
  value_list_shuffle: { output: list, slots: { LIST: list } },
  value_list_unique: { output: list, slots: { LIST: list } },
  value_list_filter_empty: { output: list, slots: { LIST: list } },
  value_list_length_native: { output: number, slots: { LIST: list } },
  value_list_index_of: { output: number, slots: { ITEM: any, LIST: list } },
  value_list_set: { output: list, slots: { LIST: list, INDEX: number, ITEM: any } },
  value_list_append_native: { output: list, slots: { ITEM: any, LIST: list } },
  value_list_concat: { output: list, slots: { LEFT: list, RIGHT: list } },
  value_list_count_value: { output: number, slots: { ITEM: any, LIST: list } },
  value_list_remove_value: { output: list, slots: { ITEM: any, LIST: list } },
  value_list_remove_at: { output: list, slots: { LIST: list, INDEX: number } },

  // Objects and JSON
  value_null: { output: null },
  value_empty_object: { output: object },
  value_object_of: { output: object },
  value_type_of: { output: text, slots: { VALUE: any } },
  value_rss_field: { output: text },
  value_xml_parse: { output: object, slots: { VALUE: text } },
  value_rss_parse: { output: object, slots: { VALUE: text } },
  value_xml_stringify: { output: text, slots: { VALUE: object } },
  value_json_parse: { output: null, slots: { VALUE: text } },
  value_json_stringify: { output: text, slots: { VALUE: optional } },
  value_json_path: { output: null, slots: { PATH: text, VALUE: optional } },
  value_object_create: { output: object, slots: { KEY: text, VALUE: any } },
  value_object_get: { output: null, slots: { OBJECT: object, KEY: text } },
  value_object_set: { output: object, slots: { OBJECT: object, KEY: text, VALUE: any } },
  value_object_remove: { output: object, slots: { KEY: text, OBJECT: object } },
  value_object_keys: { output: list, slots: { OBJECT: object } },
  value_object_values: { output: list, slots: { OBJECT: object } },
  value_object_entries: { output: list, slots: { OBJECT: object } },
  value_object_merge: { output: object, slots: { LEFT: object, RIGHT: object } },

  // Variables
  variable_get: { output: null },
  variable_default: { output: null, slots: { FALLBACK: any } },
  variable_keys: { output: list },
  stored_variable: { output: null, slots: { NAME: text } },
  score_get: { output: number, slots: { PARTICIPANT: text } },
  scoreboard: { output: list },
  variable_set: { slots: { VALUE: any } },
  stored_variable_set: { slots: { VALUE: any, NAME: text } },
  variable_set_ttl: { slots: { VALUE: any, TTL: number } },
  variable_change: { slots: { BY: number } },
  variable_compare_and_set: { slots: { EXPECTED: any, VALUE: any } },
  variable_list_append: { slots: { ITEM: any } },
  variable_list_remove: { slots: { ITEM: any } },
  variable_object_set: { slots: { KEY: text, VALUE: any } },
  mutex_acquire: { slots: { TTL: number } },
  mutex_release: { slots: { TOKEN: optional } },
  remove_warning: { slots: { NUMBER: number } },
  score_set: { slots: { PARTICIPANT: text, SCORE: number } },
  score_change: { slots: { PARTICIPANT: text, BY: number } },

  // Control, subflows, tasks and network
  flow_wait_until: { slots: { TIMESTAMP: number } },
  flow_increment_metric: { slots: { BY: number } },
  flow_repeat: { slots: { COUNT: number } },
  flow_while: { slots: { CONDITION: boolean } },
  flow_for_each: { slots: { LIST: text } },
  flow_for_each_value: { slots: { LIST: list } },
  suggest_choices: { slots: { LIST: any } },
  show_pages: { slots: { LIST: any } },
  flow_cooldown: { slots: { SECONDS: number } },
  flow_throttle: { slots: { SECONDS: number } },
  flow_debounce: { slots: { SECONDS: number, PAYLOAD: optional } },
  flow_assert: { slots: { CONDITION: boolean, MESSAGE: text } },
  flow_throw: { slots: { MESSAGE: text } },
  flow_return: { slots: { VALUE: optional } },
  subflow_call: { slots: { ARG1: optional, ARG2: optional, ARG3: optional } },
  emit_custom_event: { slots: { PAYLOAD: optional } },
  flow_schedule_task: { slots: { TIMESTAMP: number, PAYLOAD: optional } },
  flow_cancel_task: { slots: { TASK_ID: text } },
  value_created_task_id: { output: text },
  value_custom_event_payload: { output: null, slots: { PATH: text } },
  value_webhook_payload: { output: null, slots: { PATH: text } },
  value_webhook_header: { output: text, slots: { NAME: text } },
  flow_http_json_request: { slots: { JSON: optional } },
  flow_webhook_json_response: { slots: { JSON: optional } },
};

/** What a slot takes, or null for an input that holds no value. */
export function slotType(blockType: string, input: string): SlotType | null {
  return VALUE_SIGNATURES[blockType]?.slots?.[input] ?? collectionSlotType(blockType, input);
}

/** The slot's type as a Blockly check: null lets everything in. */
export function slotCheck(slot: SlotType): ValueType | null {
  return slot === "Any" || slot === "Optional" ? null : slot;
}

/**
 * Whether a value fits a slot. Text slots show numbers and yes/no values as text, and number
 * slots read the text of an option or a variable; lists and objects only fit their own slots.
 */
export function fitsSlot(value: ValueType | null, slot: ValueType | null): boolean {
  if (value === null || slot === null || value === slot) {
    return true;
  }
  switch (slot) {
    case "String":
      return value === "Number" || value === "Boolean";
    case "Number":
      return value === "String";
    default:
      return false;
  }
}
