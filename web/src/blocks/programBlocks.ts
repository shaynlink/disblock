/**
 * The blocks that stand for a program: the way back from what `generate.ts` makes. Programs
 * saved through the API have no blocks of their own, so the editor makes them from here.
 *
 * Most parts of a program carry the names of the fields and slots of their block, in lower
 * case. The tables below only spell out the others, and TypeScript refuses a table that forgets
 * a trigger, an action or a value of the program.
 */
import type * as Blockly from "blockly";
import type {
  AttachmentSpec,
  ButtonSpec,
  CommandOption,
  ComponentRow,
  Embed,
  Expr,
  Handler,
  ImageSpec,
  LayoutComponent,
  Localizations,
  ModalInputSpec,
  PollSpec,
  Statement,
  Subflow,
  Trigger,
} from "../types.ts";
import { isLayoutComponent } from "../discord/layout.ts";
import { blockArgs, blockStructures } from "./blocks.ts";
import { CANVAS_BLOCK, canvasSlotInput, MAX_COLLECTION_SIZE } from "./collectionSlots.ts";
import { balanced, numberExpr, TEXT_CASES, TEXT_OP_BLOCKS, TIMEOUT_UNITS } from "./generate.ts";
import { type BlockTranslations, type TextPart } from "./translations.ts";
import { typedNumber } from "./typedValue.ts";
import { slotType } from "./valueTypes.ts";
import { WEEKDAYS, weekdayField } from "./calendar.ts";

type BlockState = Blockly.serialization.blocks.State;
type ConnectionState = Blockly.serialization.blocks.ConnectionState;
type Fields = Record<string, unknown>;
type Inputs = Record<string, ConnectionState>;

/** What a part of a program holds, optional entries being absent or null. */
type Part = Readonly<Record<string, unknown>>;

/** The names of a block's fields and slots that differ from those of the program. */
type Names = Readonly<Record<string, string>>;

const ARGS = new Map(
  blockStructures.map((structure) => [structure.type, blockArgs(structure).flat()]),
);

/** Blocks stacked one below the other. */
export function chain(states: readonly BlockState[]): BlockState | null {
  return states.reduceRight<BlockState | null>(
    (next, state) => (next ? { ...state, next: { block: next } } : state),
    null,
  );
}

function stacked(name: string, states: readonly BlockState[]): Inputs {
  const block = chain(states);
  return block ? { [name]: { block } } : {};
}

function isBlank(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

/**
 * A block with every field and slot the program names. A text the program leaves out is emptied,
 * for the block's own first text not to come up in its place.
 */
function fill(type: string, part: Part, names: Names = {}): BlockState {
  const fields: Fields = {};
  const inputs: Inputs = {};
  for (const { type: kind, name = "" } of ARGS.get(type) ?? []) {
    const value = part[names[name] ?? name.toLowerCase()];
    switch (kind) {
      case "input_value":
        if (!isBlank(value)) {
          inputs[name] = slotState(type, name, value as Expr);
        }
        break;
      case "input_statement":
        Object.assign(inputs, stacked(name, statementStates((value ?? []) as Statement[])));
        break;
      case "field_checkbox":
        fields[name] = value === true;
        break;
      case "field_dropdown":
      case "field_number":
        if (!isBlank(value)) {
          fields[name] = value;
        }
        break;
      case "field_translations":
        break;
      default:
        fields[name] = typeof value === "number" ? String(value) : (value ?? "");
    }
  }
  return {
    type,
    ...(Object.keys(fields).length > 0 ? { fields } : {}),
    ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
  };
}

function withParts(state: BlockState, fields: Fields, inputs: Inputs = {}): BlockState {
  return {
    ...state,
    fields: { ...state.fields, ...fields },
    inputs: { ...state.inputs, ...inputs },
  };
}

// Values.

/** What goes in a slot: a literal is typed in it where the slot allows, as the editor does. */
function slotState(block: string, input: string, expr: Expr): ConnectionState {
  const slot = slotType(block, input);
  if (expr.type === "text" && (slot === "String" || slot === "Any")) {
    const typed = slot === "Any" ? typedNumber(expr.value) : null;
    if (typed === null) {
      return { shadow: { type: "value_text", fields: { TEXT: expr.value } } };
    }
  }
  if (expr.type === "number" || expr.type === "decimal") {
    const number = Number(expr.value);
    if (sameJson(numberExpr(number), expr)) {
      if (slot === "Number") {
        return { shadow: { type: "value_number", fields: { NUM: number } } };
      }
      if (slot === "Any" && typedNumber(String(number)) !== null) {
        return { shadow: { type: "value_text", fields: { TEXT: String(number) } } };
      }
    }
  }
  return { block: exprState(expr) };
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

const EMPTY_LIST: Expr = { type: "empty_list" };
const EMPTY_OBJECT: Expr = { type: "empty_object" };

function listItems(expr: Expr): Expr[] | null {
  if (expr.type === "list_append_native" && expr.list.type === "empty_list") {
    return [expr.item];
  }
  if (expr.type === "list_concat") {
    const left = listItems(expr.left);
    const right = left && listItems(expr.right);
    return left && right && [...left, ...right];
  }
  return null;
}

/** The list block these nested values were made from, if one block makes exactly them. */
function listState(expr: Expr): BlockState | null {
  const items = listItems(expr);
  const rebuilt =
    items &&
    balanced<Expr>(
      items.map((item) => ({ type: "list_append_native", list: EMPTY_LIST, item })),
      EMPTY_LIST,
      (left, right) => ({ type: "list_concat", left, right }),
    );
  return items && items.length <= MAX_COLLECTION_SIZE && sameTree(rebuilt, expr)
    ? {
        type: "value_list_of",
        extraState: { size: items.length },
        inputs: Object.fromEntries(
          items.map((item, index) => [
            `ITEM${index}`,
            slotState("value_list_of", `ITEM${index}`, item),
          ]),
        ),
      }
    : null;
}

function objectEntries(expr: Expr): { key: string; value: Expr }[] | null {
  if (expr.type === "object_create" && expr.key.type === "text") {
    return [{ key: expr.key.value, value: expr.value }];
  }
  if (expr.type === "object_merge") {
    const left = objectEntries(expr.left);
    const right = left && objectEntries(expr.right);
    return left && right && [...left, ...right];
  }
  return null;
}

/** The object block these nested values were made from, if one block makes exactly them. */
function objectState(expr: Expr): BlockState | null {
  const entries = objectEntries(expr);
  const rebuilt =
    entries &&
    balanced<Expr>(
      entries.map(({ key, value }) => ({
        type: "object_create",
        key: { type: "text", value: key },
        value,
      })),
      EMPTY_OBJECT,
      (left, right) => ({ type: "object_merge", left, right }),
    );
  return entries && entries.length <= MAX_COLLECTION_SIZE && sameTree(rebuilt, expr)
    ? {
        type: "value_object_of",
        extraState: { size: entries.length },
        fields: Object.fromEntries(entries.map(({ key }, index) => [`KEY${index}`, key])),
        inputs: Object.fromEntries(
          entries.map(({ value }, index) => [
            `VALUE${index}`,
            slotState("value_object_of", `VALUE${index}`, value),
          ]),
        ),
      }
    : null;
}

function replacementsState(expr: Extract<Expr, { type: "text_replace_many" }>): BlockState {
  const type = "value_text_replace_many";
  const slots = expr.replacements.flatMap(({ from, to }, index) => [
    [`FROM${index}`, from] as const,
    [`TO${index}`, to] as const,
  ]);
  return {
    ...withParts(
      fill(type, expr),
      {},
      Object.fromEntries(slots.map(([name, value]) => [name, slotState(type, name, value)])),
    ),
    extraState: { size: expr.replacements.length },
  };
}

/** Whether two values are written the same, whatever the order of their entries. */
function sameTree(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (typeof left !== "object" || typeof right !== "object" || !left || !right) {
    return false;
  }
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => sameTree((left as Part)[key], (right as Part)[key]))
  );
}

type ExprStates = {
  readonly [T in Expr["type"]]: (expr: Extract<Expr, { type: T }>) => BlockState;
};

const block =
  (type: string, names?: Names) =>
  (part: object): BlockState =>
    fill(type, part as Part, names);

const numberTest =
  (test: "even" | "odd" | "number") =>
  (expr: { value: Expr }): BlockState =>
    withParts(fill("logic_number_test", expr), { TEST: test });

const operation =
  (op: "and" | "or") =>
  (expr: { left: Expr; right: Expr }): BlockState =>
    withParts(fill("logic_operation", expr), { OP: op });

const boundary =
  (type: string) =>
  (expr: { end: boolean }): BlockState =>
    withParts(fill(type, expr), { BOUNDARY: expr.end ? "end" : "start" });

const booleanState = (value: boolean): BlockState => ({
  type: "logic_boolean",
  fields: { VALUE: String(value) },
});

const EXPR_STATES: ExprStates = {
  null: block("value_null"),
  empty_list: block("value_empty_list"),
  empty_object: block("value_empty_object"),
  text: block("value_text", { TEXT: "value" }),
  number: block("value_number", { NUM: "value" }),
  decimal: block("value_decimal"),
  boolean: ({ value }) => booleanState(value),
  variable: block("variable_get"),
  variable_default: block("variable_default"),
  variable_keys: block("variable_keys"),
  stored_variable: block("stored_variable"),
  score: block("score_get"),
  scoreboard: block("scoreboard"),
  warning_count: block("warning_count"),
  warnings: block("warning_list"),
  option: block("value_option"),
  selected: block("value_selected"),
  modal_field: block("value_modal_field"),
  member_roles: block("value_member_roles"),
  message_attachment_urls: block("value_message_attachment_urls"),
  message_embeds: block("value_message_embeds"),
  target: block("value_target"),
  custom_event_payload: block("value_custom_event_payload"),
  created_task_id: block("value_created_task_id"),
  webhook_payload: block("value_webhook_payload"),
  webhook_header: block("value_webhook_header"),
  mention: block("value_discord_mention"),
  message_link: block("value_message_link"),
  random: block("value_random"),
  generate_uuid: block("value_generate_uuid"),
  math: block("value_math"),
  number_unary: block("value_number_unary"),
  number_binary: block("value_number_binary"),
  clamp: block("value_clamp"),
  map_range: block("value_map_range"),
  random_decimal: block("value_random_decimal"),
  is_even: numberTest("even"),
  is_odd: numberTest("odd"),
  is_number: numberTest("number"),
  is_discord_id: block("logic_is_discord_id"),
  is_email: block("logic_is_email"),
  is_url: block("logic_is_url"),
  between: block("logic_between"),
  compare: block("logic_compare"),
  regex_matches: block("logic_regex_matches"),
  regex_find_first: block("value_regex_find_first"),
  regex_find_all: block("value_regex_find_all"),
  regex_replace: block("value_regex_replace"),
  regex_named_group: block("value_regex_named_group"),
  regex_is_valid: block("logic_regex_is_valid"),
  and: operation("and"),
  or: operation("or"),
  xor: block("logic_xor"),
  not: block("logic_not"),
  has_role: block("has_role"),
  has_any_role: block("logic_has_any_role"),
  has_all_roles: block("logic_has_all_roles"),
  // Everyone has the permission that asks for none.
  has_permission: ({ permission }) =>
    permission === "everyone"
      ? booleanState(true)
      : { type: "has_permission", fields: { PERMISSION: permission.toUpperCase() } },
  member_is_timed_out: block("logic_member_is_timed_out"),
  user_account_age: block("value_user_account_age"),
  member_join_age: block("value_member_join_age"),
  text_op: (expr) => {
    const own = [...TEXT_OP_BLOCKS].find(([, op]) => op === expr.op);
    return fill(
      own?.[0] ?? (TEXT_CASES.includes(expr.op) ? "value_text_case" : "value_text_op"),
      expr,
    );
  },
  text_replace: block("value_text_replace"),
  text_replace_first: block("value_text_replace_first"),
  text_replace_many: replacementsState,
  text_encode: block("value_text_encode"),
  text_decode: block("value_text_decode"),
  text_hash: block("value_text_hash"),
  text_hmac: block("value_text_hmac"),
  text_between: block("value_text_between"),
  url_part: block("value_url_part"),
  url_parameter: block("value_url_parameter"),
  number_base: block("value_number_base"),
  text_substring: block("value_text_substring"),
  text_char_at: block("value_text_char_at"),
  text_index_of: block("value_text_index_of"),
  text_truncate: block("value_text_truncate"),
  text_pad: (expr) => withParts(fill("value_text_pad", expr), { SIDE: expr.end ? "end" : "start" }),
  text_repeat: block("value_text_repeat"),
  parse_number: block("value_parse_number"),
  format_number: block("value_format_number"),
  parse_boolean: block("value_parse_boolean"),
  split_text: block("value_list_split"),
  join_list: block("value_list_join"),
  csv_parse: block("value_csv_parse"),
  csv_stringify: block("value_csv_stringify"),
  list_first: block("value_list_first"),
  list_last: block("value_list_last"),
  list_slice: block("value_list_slice"),
  list_reverse: block("value_list_reverse"),
  list_sort: block("value_list_sort"),
  list_shuffle: block("value_list_shuffle"),
  list_unique: block("value_list_unique"),
  list_filter_empty: block("value_list_filter_empty"),
  list_length_native: block("value_list_length_native"),
  list_contains_value: block("logic_list_contains_value"),
  list_count_value: block("value_list_count_value"),
  list_index_of: block("value_list_index_of"),
  list_set: block("value_list_set"),
  list_append_native: (expr) => listState(expr) ?? fill("value_list_append_native", expr),
  list_concat: (expr) => listState(expr) ?? fill("value_list_concat", expr),
  list_remove_value: block("value_list_remove_value"),
  list_remove_at: block("value_list_remove_at"),
  rss_parse: block("value_rss_parse"),
  xml_parse: block("value_xml_parse"),
  xml_stringify: block("value_xml_stringify"),
  rss_field: block("value_rss_field"),
  json_parse: block("value_json_parse"),
  json_stringify: block("value_json_stringify"),
  json_path: block("value_json_path"),
  object_create: (expr) => objectState(expr) ?? fill("value_object_create", expr),
  object_get: block("value_object_get"),
  object_has_key: block("logic_object_has_key"),
  object_set: block("value_object_set"),
  object_remove: block("value_object_remove"),
  object_keys: block("value_object_keys"),
  object_values: block("value_object_values"),
  object_entries: block("value_object_entries"),
  object_merge: (expr) => objectState(expr) ?? fill("value_object_merge", expr),
  random_choice: block("value_random_choice"),
  random_choice_weighted: block("value_random_choice_weighted"),
  discord_timestamp: block("value_discord_timestamp", { OFFSET: "offset_seconds" }),
  date_now: block("value_date_now"),
  date_parse_iso: block("value_date_parse_iso"),
  date_from_parts: block("value_date_from_parts"),
  date_from_parts_timezone: block("value_date_from_parts_timezone"),
  date_add: block("value_date_add"),
  date_difference: block("value_date_difference"),
  date_part: block("value_date_part"),
  date_part_timezone: block("value_date_part_timezone"),
  date_format: block("value_date_format"),
  date_format_offset: block("value_date_format_offset", { OFFSET: "offset_minutes" }),
  date_format_timezone: block("value_date_format_timezone"),
  date_boundary: boundary("value_date_boundary"),
  date_boundary_timezone: boundary("value_date_boundary_timezone"),
  discord_timestamp_at: block("value_discord_timestamp_at"),
  ternary: block("logic_ternary"),
  var_exists: block("logic_var_exists"),
  is_empty: block("logic_is_empty"),
  is_defined: block("logic_is_defined"),
  value_type: block("value_type_of"),
  value_length: block("value_length_of"),
  same_type: block("logic_same_type"),
  text_concat: block("value_concat"),
  coalesce: block("value_coalesce"),
  list_length: block("value_list_length"),
  list_get: block("value_list_get"),
  list_contains: block("logic_list_contains"),
  list_append: block("value_list_append"),
  list_remove: block("value_list_remove"),
};

function exprState(expr: Expr): BlockState {
  return (EXPR_STATES[expr.type] as (expr: Expr) => BlockState)(expr);
}

// What messages hold.

function embedState(embed: Embed): BlockState {
  const { author, footer } = embed;
  const parts = [
    ...(embed.url ? [fill("embed_url", { url: embed.url })] : []),
    ...(author ? [fill("embed_author", { ...author })] : []),
    ...(embed.fields ?? []).map((field) => fill("embed_field", { ...field })),
    ...(embed.thumbnail_url ? [fill("embed_thumbnail", { url: embed.thumbnail_url })] : []),
    ...(embed.image_url ? [fill("embed_image", { url: embed.image_url })] : []),
    ...(footer ? [fill("embed_footer", { ...footer })] : []),
  ];
  const { title, description, color, timestamp } = embed;
  return withParts(
    { type: "embed" },
    {
      TITLE: title ?? "",
      DESCRIPTION: description ?? "",
      COLOR: color ?? "",
      TIMESTAMP: timestamp,
    },
    stacked("PARTS", parts),
  );
}

function buttonState(button: ButtonSpec): BlockState {
  return fill(button.type === "link" ? "component_link_button" : "component_button", {
    ...button,
  });
}

function imageState(image: ImageSpec): BlockState {
  return fill("layout_image", { ...image });
}

function layoutState(component: LayoutComponent): BlockState {
  switch (component.type) {
    case "text":
      return fill("layout_text", { content: component.content });
    case "section": {
      const { accessory, content } = component;
      return withParts(
        fill("layout_section", { content }),
        {},
        stacked("ACCESSORY", [
          accessory.type === "image" ? imageState(accessory.image) : buttonState(accessory.button),
        ]),
      );
    }
    case "gallery":
      return withParts(
        { type: "layout_gallery" },
        {},
        stacked("IMAGES", component.images.map(imageState)),
      );
    case "separator":
      return {
        type: "layout_separator",
        fields: { LINE: component.line !== false, SPACE: component.large ? "large" : "small" },
      };
    case "container":
      return withParts(
        fill("layout_container", { color: component.color, spoiler: component.spoiler }),
        {},
        stacked("COMPONENTS", componentStates(component.components)),
      );
  }
}

function rowState(row: Exclude<ComponentRow, { type: "buttons" }>): BlockState {
  if (isLayoutComponent(row)) {
    return layoutState(row);
  }
  const bounds = { MIN: row.min_values ?? 1, MAX: row.max_values ?? 1 };
  if (row.type === "entity_select_menu") {
    return withParts(fill("component_entity_select_menu", { ...row }), {
      ...bounds,
      CHANNEL_FILTER: (row.channel_types ?? []).join(", "),
    });
  }
  const { options, ...menu } = row;
  return withParts(
    fill("component_select_menu", menu),
    bounds,
    stacked(
      "OPTIONS",
      options.map((option) => fill("select_option", { ...option })),
    ),
  );
}

/** Buttons side by side make one row, so two rows of them need a block in between. */
function componentStates(rows: readonly ComponentRow[]): BlockState[] {
  return rows.flatMap((row, index) => {
    if (row.type !== "buttons") {
      return [rowState(row)];
    }
    const buttons = row.buttons.map(buttonState);
    return rows[index - 1]?.type === "buttons"
      ? [{ type: "component_new_row" }, ...buttons]
      : buttons;
  });
}

function pollState(poll: PollSpec): BlockState {
  return withParts(
    fill("message_poll", { question: poll.question, duration: poll.duration_hours }),
    { MULTISELECT: poll.allow_multiselect },
    stacked(
      "ANSWERS",
      poll.answers.map((answer) => fill("poll_answer", { ...answer })),
    ),
  );
}

/**
 * A file, or the canvas drawn in its place. A program only has the names of the canvas's arguments,
 * which stand for their IDs until the block follows its canvas (`followCanvas_`).
 */
function attachmentState({ filename, content, canvas }: AttachmentSpec): BlockState {
  if (!canvas) {
    return fill("message_attachment", { filename, content });
  }
  const args = Object.entries(canvas.args ?? {});
  return {
    type: CANVAS_BLOCK,
    fields: { CANVAS: canvas.id, IN_EMBED: canvas.in_embed === true },
    extraState: { args: args.map(([name]) => ({ id: name, name })) },
    inputs: Object.fromEntries(
      args.map(([name, value]) => {
        const input = canvasSlotInput({ id: name });
        return [input, slotState(CANVAS_BLOCK, input, value)];
      }),
    ),
  };
}

type Rich = Partial<
  Pick<
    Extract<Statement, { type: "reply" }>,
    "embeds" | "components" | "poll" | "attachments" | "content"
  >
>;

function isRich({ embeds, components, poll, attachments }: Rich): boolean {
  return Boolean(embeds?.length || components?.length || poll || attachments?.length);
}

/** A block that sends a message, with what goes in its slots. */
function messageState(
  type: string,
  part: Rich & { type: Statement["type"] },
  names?: Names,
): BlockState {
  const { embeds, components, poll, attachments, ...rest } = part;
  return withParts(
    fill(type, rest, names),
    {},
    {
      ...stacked("EMBEDS", (embeds ?? []).map(embedState)),
      ...stacked("COMPONENTS", componentStates(components ?? [])),
      ...stacked("POLL", poll ? [pollState(poll)] : []),
      ...stacked(
        "ATTACHMENTS",
        (attachments ?? []).map((file) => attachmentState(file)),
      ),
    },
  );
}

const message =
  (type: string) =>
  (statement: Rich & { type: Statement["type"] }): BlockState =>
    messageState(type, statement);

function modalInputState(input: ModalInputSpec): BlockState {
  return fill("modal_text_input", { ...input });
}

// Actions.

type StatementStates = {
  readonly [T in Statement["type"]]: (statement: Extract<Statement, { type: T }>) => BlockState;
};

interface ChannelChoice {
  channel_id?: string;
  clear_channel?: boolean;
}

const guildChannel =
  (type: string, otherwise: "keep" | "set") =>
  (part: ChannelChoice): BlockState =>
    withParts(fill(type, { ...part }), {
      CHANNEL_MODE: part.clear_channel ? "clear" : part.channel_id ? "set" : otherwise,
    });

const threadStart =
  (type: string) =>
  (part: { auto_archive_minutes?: number }): BlockState =>
    withParts(fill(type, { ...part }), {
      ARCHIVE: String(part.auto_archive_minutes ?? "default"),
    });

/** Yes, no, or left as it is. */
const change = (value: boolean | null | undefined): string =>
  isBlank(value) ? "keep" : String(value);

function ifState({
  condition,
  then,
  else: otherwise,
}: Extract<Statement, { type: "if" }>): BlockState {
  const [only] = otherwise;
  if (otherwise.length === 0) {
    return fill("logic_if_only", { condition, then });
  }
  return otherwise.length === 1 && only.type === "if"
    ? fill("logic_if_elseif", {
        cond1: condition,
        then1: then,
        cond2: only.condition,
        then2: only.then,
        else: only.else,
      })
    : fill("logic_if", { condition, then, else: otherwise });
}

function switchState({
  value,
  cases,
  default: otherwise,
}: Extract<Statement, { type: "switch" }>): BlockState {
  const type = "logic_switch_three";
  const state = fill(type, { value, default: otherwise });
  return {
    ...state,
    extraState: { size: cases.length },
    inputs: {
      ...state.inputs,
      ...Object.fromEntries(
        cases.map((entry, index) => [
          `CASE${index + 1}`,
          slotState(type, `CASE${index + 1}`, entry.value),
        ]),
      ),
      ...Object.assign(
        {},
        ...cases.map((entry, index) => stacked(`THEN${index + 1}`, statementStates(entry.then))),
      ),
    },
  };
}

function httpRequestState(statement: Extract<Statement, { type: "http_request" }>): BlockState {
  const { auth, retry, pagination, json_body, ...request } = statement;
  const token = auth?.type === "bearer" ? auth.token : auth?.credentials;
  return withParts(
    fill(json_body ? "flow_http_json_request" : "flow_http_request", {
      ...request,
      json: json_body,
      timeout: statement.timeout_seconds,
    }),
    {
      AUTH: auth?.type ?? "none",
      AUTH_VALUE: token ?? "",
      RETRY_ATTEMPTS: retry?.attempts ?? 1,
      RETRY_BACKOFF: retry?.backoff_seconds ?? 1,
      PAGE_PARAMETER: pagination?.page_parameter ?? "",
      PAGE_START: pagination?.start_page ?? 1,
      PAGE_MAX: pagination?.max_pages ?? 1,
      PAGE_STOP_EMPTY: pagination?.stop_on_empty ?? false,
    },
  );
}

function timeoutState(statement: Extract<Statement, { type: "timeout" }>): BlockState {
  const units = (["days", "hours", "minutes", "seconds"] as const).filter(
    (unit) => statement.seconds % TIMEOUT_UNITS[unit] === 0,
  );
  return withParts(fill("timeout_member", { ...statement }), {
    MINUTES: statement.seconds / TIMEOUT_UNITS[units[0]],
    UNIT: units[0],
  });
}

const STATEMENT_STATES: StatementStates = {
  reply: (statement) => messageState(isRich(statement) ? "reply_rich" : "reply", statement),
  defer_interaction: block("defer_interaction"),
  followup_interaction: message("followup_interaction"),
  send_message: (statement) =>
    messageState(
      isRich(statement) || statement.reply_to_message_id ? "send_rich_message" : "send_message",
      statement,
      { REPLY_TO: "reply_to_message_id" },
    ),
  send_temporary_message: block("send_temporary_message"),
  transfer_message: block("transfer_message"),
  update_message: message("update_message"),
  edit_original_interaction_response: message("edit_original_interaction_response"),
  delete_original_interaction_response: block("delete_original_interaction_response"),
  show_modal: ({ inputs, ...modal }) =>
    withParts(fill("show_modal", modal), {}, stacked("INPUTS", inputs.map(modalInputState))),
  create_thread_from_message: threadStart("create_thread_from_message"),
  create_thread: threadStart("create_thread"),
  create_forum_post: message("create_forum_post"),
  join_thread: block("join_thread"),
  create_channel: (statement) =>
    withParts(fill("create_channel", { ...statement }), {
      SLOWMODE_SECONDS: statement.slowmode_seconds ?? 0,
    }),
  create_temporary_voice: (statement) =>
    withParts(fill("create_temporary_voice", { ...statement }), {
      USER_LIMIT: statement.user_limit ?? 0,
    }),
  delete_channel: block("delete_channel"),
  set_channel_permission: block("set_channel_permission"),
  update_thread: (statement) =>
    withParts(fill("update_thread", { ...statement }), {
      ARCHIVED: change(statement.archived),
      LOCKED: change(statement.locked),
    }),
  add_thread_member: block("add_thread_member"),
  remove_thread_member: block("remove_thread_member"),
  pin_message: block("pin_message"),
  unpin_message: block("unpin_message"),
  publish_message: block("publish_message"),
  bulk_delete_messages: block("bulk_delete_messages"),
  add_role: block("add_role"),
  remove_role: block("remove_role"),
  timeout: timeoutState,
  kick: block("kick_member"),
  ban: block("ban_member"),
  unban: block("unban_user"),
  warn_member: block("warn_member"),
  remove_warning: block("remove_warning"),
  clear_warnings: block("clear_warnings"),
  remove_timeout: block("remove_timeout"),
  set_nickname: block("set_nickname"),
  moderate_voice: block("moderate_voice"),
  set_member_role: block("set_member_role"),
  create_role: block("create_role"),
  update_role: block("update_role"),
  set_role_position: block("set_role_position"),
  update_guild: block("update_guild"),
  update_guild_widget: guildChannel("update_guild_widget", "keep"),
  update_guild_rules_channel: guildChannel("update_guild_rules_channel", "set"),
  update_guild_public_updates_channel: guildChannel("update_guild_public_updates_channel", "set"),
  update_guild_system_channel: guildChannel("update_guild_system_channel", "set"),
  delete_role: block("delete_role"),
  create_guild_sticker: block("create_guild_sticker"),
  update_guild_sticker: block("update_guild_sticker"),
  create_guild_emoji: block("create_guild_emoji"),
  delete_guild_emoji: block("delete_guild_emoji"),
  update_guild_emoji: block("update_guild_emoji"),
  delete_guild_sticker: block("delete_guild_sticker"),
  create_automod_rule: block("create_automod_rule"),
  update_automod_rule: block("update_automod_rule"),
  delete_automod_rule: block("delete_automod_rule"),
  delete_message: block("delete_triggering_message"),
  delete_message_by_id: block("delete_message_by_id"),
  edit_message: message("edit_message"),
  clear_reactions: block("clear_reactions"),
  remove_user_reaction: block("remove_user_reaction"),
  end_poll: block("end_poll"),
  create_invite: block("create_invite"),
  delete_invite: block("delete_invite"),
  create_scheduled_event: block("create_scheduled_event"),
  update_scheduled_event: block("update_scheduled_event"),
  delete_scheduled_event: block("delete_scheduled_event"),
  create_webhook: block("create_webhook"),
  update_webhook: block("update_webhook"),
  execute_webhook: message("execute_webhook"),
  delete_webhook: block("delete_webhook"),
  create_stage_instance: block("create_stage_instance"),
  update_stage_instance: block("update_stage_instance"),
  delete_stage_instance: block("delete_stage_instance"),
  update_channel: (statement) =>
    withParts(fill("update_channel", { ...statement }), {
      SLOWMODE_MODE: isBlank(statement.slowmode_seconds) ? "keep" : "set",
    }),
  trigger_typing: block("trigger_typing"),
  direct_message: block("direct_message_member"),
  react: block("react"),
  debug_log: block("flow_debug_log"),
  trace_branch: block("flow_trace_branch"),
  measure_duration: block("flow_measure_duration"),
  increment_metric: block("flow_increment_metric"),
  sample: block("flow_sample", { RATE: "rate_percent" }),
  notify_owner: block("flow_notify_owner"),
  if: ifState,
  assert: block("flow_assert"),
  throw: block("flow_throw"),
  try_catch: block("flow_try_catch"),
  switch: switchState,
  set_variable: block("variable_set"),
  set_stored_variable: block("stored_variable_set"),
  set_variable_ttl: block("variable_set_ttl", { TTL: "ttl_seconds" }),
  change_variable: block("variable_change"),
  compare_and_set_variable: block("variable_compare_and_set"),
  delete_variable: block("variable_delete"),
  append_variable_list: block("variable_list_append"),
  remove_variable_list: block("variable_list_remove"),
  set_variable_object_field: block("variable_object_set"),
  transaction: block("storage_transaction"),
  acquire_mutex: block("mutex_acquire", { TTL: "ttl_seconds" }),
  release_mutex: block("mutex_release"),
  set_score: block("score_set"),
  change_score: block("score_change"),
  schedule_task: block("flow_schedule_task", { NAME: "event_name" }),
  cancel_task: block("flow_cancel_task"),
  wait: block("flow_wait"),
  wait_until: block("flow_wait_until"),
  call_subflow: ({ name, arguments: values }) =>
    fill("subflow_call", { name, arg1: values?.[0], arg2: values?.[1], arg3: values?.[2] }),
  rss_subscription: block("rss_subscription"),
  rss_read: block("rss_read", { NAME: "event_name" }),
  websub_publish: block("websub_publish"),
  emit_custom_event: block("emit_custom_event"),
  return: block("flow_return"),
  stop: block("flow_stop"),
  suggest: block("suggest_choices"),
  confirm: block("ask_confirmation"),
  paginate: block("show_pages"),
  repeat: block("flow_repeat"),
  while: block("flow_while"),
  for_each: block("flow_for_each"),
  for_each_value: block("flow_for_each_value"),
  break: block("flow_break"),
  continue: block("flow_continue"),
  cooldown: block("flow_cooldown", { NAME: "key" }),
  parallel: block("flow_parallel"),
  retry: block("flow_retry", { BACKOFF: "backoff_seconds" }),
  action_timeout: block("flow_action_timeout"),
  debounce: block("flow_debounce", { NAME: "key", EVENT: "event_name" }),
  http_request: httpRequestState,
  webhook_response: ({ json_body, ...response }) =>
    fill(json_body ? "flow_webhook_json_response" : "flow_webhook_response", {
      ...response,
      json: json_body,
    }),
  discord_read: block("flow_discord_read"),
};

function statementState(statement: Statement): BlockState {
  return (STATEMENT_STATES[statement.type] as (statement: Statement) => BlockState)(statement);
}

/** The blocks nothing can follow: what the program has after them never runs. */
const LAST_BLOCKS = new Set(
  blockStructures
    .filter(({ previousStatement, nextStatement }) => previousStatement && !nextStatement)
    .map(({ type }) => type),
);

function statementStates(statements: readonly Statement[]): BlockState[] {
  const states = statements.map(statementState);
  const last = states.findIndex(({ type }) => LAST_BLOCKS.has(type));
  return last === -1 ? states : states.slice(0, last + 1);
}

// Triggers.

type Translated = Partial<Record<`${TextPart}_localizations`, Localizations | null>>;

/** Keeps the translations of a block's texts where its block does. */
function withTranslations(
  state: BlockState,
  part: Translated,
  parts: readonly TextPart[],
): BlockState {
  const translations: BlockTranslations = {};
  for (const name of parts) {
    const localizations = part[`${name}_localizations`];
    if (localizations && Object.keys(localizations).length > 0) {
      translations[name] = localizations;
    }
  }
  return Object.keys(translations).length > 0 ? { ...state, extraState: { translations } } : state;
}

function optionState(option: CommandOption): BlockState {
  const { choices, autocomplete, channel_types, file_types, ...rest } = option;
  const state = withParts(
    fill("command_option", rest),
    {
      AUTOCOMPLETE: (autocomplete ?? []).join(", "),
      CHANNEL_TYPES: (channel_types ?? []).join(", "),
      FILE_TYPES: (file_types ?? []).join(", "),
    },
    stacked(
      "CHOICES",
      (choices ?? []).map((choice) =>
        withTranslations(
          fill("command_option_choice", { name: choice.name, value: choice.value }),
          choice,
          ["name"],
        ),
      ),
    ),
  );
  return withTranslations(state, option, ["name", "description"]);
}

/** The places in the order the block's list names them, whatever theirs in the program. */
function places<T extends string>(
  chosen: readonly T[] | null | undefined,
  order: readonly T[],
): T[] {
  return order.filter((place) => (chosen?.length ? chosen : [order[0]]).includes(place));
}

export const COMMAND_CONTEXTS = ["guild", "bot_dm", "private_channel"] as const;
export const COMMAND_INSTALLATIONS = ["guild_install", "user_install"] as const;

type CommandTrigger = Extract<
  Trigger,
  { type: "slash_command" | "slash_subcommand" | "user_command" | "message_command" }
>;

const command =
  (parts: readonly TextPart[]) =>
  (trigger: CommandTrigger): BlockState => {
    const { options, ...rest } = { options: [], ...trigger };
    const permission = "default_permission" in trigger ? trigger.default_permission : undefined;
    const state = withParts(
      fill(trigger.type, rest),
      {
        CONTEXTS: places(trigger.contexts, COMMAND_CONTEXTS).join("_"),
        INSTALLATION: places(trigger.integration_types, COMMAND_INSTALLATIONS).join("_"),
        ...(trigger.type === "slash_subcommand"
          ? {}
          : { PERMISSION: (permission ?? "everyone").toUpperCase() }),
      },
      stacked("OPTIONS", options.map(optionState)),
    );
    return withTranslations(state, trigger, parts);
  };

function calendarState({
  hour,
  minute,
  timezone,
  repeat,
}: Extract<Trigger, { type: "calendar" }>): BlockState {
  const state = withParts(fill("calendar", { hour, minute, timezone }), { REPEAT: repeat.type });
  switch (repeat.type) {
    case "daily":
      return state;
    case "weekly":
      return withParts(
        state,
        Object.fromEntries(WEEKDAYS.map((day) => [weekdayField(day), repeat.days.includes(day)])),
      );
    case "monthly":
      return withParts(state, { DAY: repeat.day });
  }
}

type TriggerStates = {
  readonly [T in Trigger["type"]]: (trigger: Extract<Trigger, { type: T }>) => BlockState;
};

const TRIGGER_STATES: TriggerStates = {
  slash_command: command(["name", "description"]),
  slash_subcommand: command(["command", "group", "name", "description"]),
  autocomplete: block("autocomplete"),
  user_command: command(["name"]),
  message_command: command(["name"]),
  modal_submit: block("modal_submit"),
  member_join: block("member_join"),
  member_leave: block("member_leave"),
  member_update: block("member_update"),
  member_ban: block("member_ban"),
  member_unban: block("member_unban"),
  message_contains: block("message_contains"),
  message_create: block("message_create"),
  message_edit: block("message_edit"),
  message_delete: block("message_delete"),
  reaction_add: block("reaction_add"),
  reaction_remove: block("reaction_remove"),
  thread_create: block("thread_create"),
  channel_create: block("channel_create"),
  channel_update: block("channel_update"),
  channel_delete: block("channel_delete"),
  role_create: block("role_create"),
  role_update: block("role_update"),
  role_delete: block("role_delete"),
  invite_create: block("invite_create"),
  invite_delete: block("invite_delete"),
  guild_scheduled_event: block("guild_scheduled_event"),
  audit_log_entry_create: block("audit_log_entry_create"),
  stage_instance_event: block("stage_instance_event"),
  webhooks_update: block("webhooks_update"),
  guild_expressions_update: block("guild_expressions_update"),
  automod_execution: block("automod_execution"),
  poll_vote_add: block("poll_vote_add"),
  poll_vote_remove: block("poll_vote_remove"),
  voice_state_update: block("voice_state_update"),
  voice_join: block("voice_join"),
  voice_leave: block("voice_leave"),
  voice_move: block("voice_move"),
  button_click: block("button_click"),
  select_menu: block("select_menu_trigger"),
  schedule: block("schedule"),
  at_time: block("at_time"),
  calendar: calendarState,
  rss_item: block("rss_item"),
  custom_event: block("custom_event"),
  on_error: block("on_error"),
  webhook_received: block("webhook_received"),
};

/** A trigger with its actions. */
export function handlerState({ trigger, actions }: Handler): BlockState {
  const state = (TRIGGER_STATES[trigger.type] as (trigger: Trigger) => BlockState)(trigger);
  return withParts(state, {}, stacked("ACTIONS", statementStates(actions)));
}

/** A subflow with its actions. */
export function subflowState({ name, parameters, actions }: Subflow): BlockState {
  return fill("subflow_def", { name, parameters: (parameters ?? []).join(", "), actions });
}
