import { LIST_ITEMS_MUTATOR, OBJECT_ENTRIES_MUTATOR } from "../collectionSlots.ts";
import {
  NAME_EXTENSION,
  VARIABLE_EXTENSION,
  SCOPES,
  COMMAND_PERMISSION_OPTIONS,
} from "./shared.ts";

/** Conditions, loops, branches and the first values they use. */
export const logicBlocks = [
  {
    type: "logic_if",
    args0: [{ type: "input_value", name: "CONDITION" }],
    args1: [{ type: "input_statement", name: "THEN", check: "action" }],
    args2: [{ type: "input_statement", name: "ELSE", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Runs the first branch when the condition holds, the second one otherwise.",
  },
  {
    type: "logic_if_only",
    args0: [{ type: "input_value", name: "CONDITION" }],
    args1: [{ type: "input_statement", name: "THEN", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Compact conditional block that runs actions only when the condition is true.",
  },
  {
    type: "logic_if_elseif",
    args0: [{ type: "input_value", name: "COND1" }],
    args1: [{ type: "input_statement", name: "THEN1", check: "action" }],
    args2: [{ type: "input_value", name: "COND2" }],
    args3: [{ type: "input_statement", name: "THEN2", check: "action" }],
    args4: [{ type: "input_statement", name: "ELSE", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Checks two conditions in sequence with a fallback else branch.",
  },
  {
    type: "logic_switch_three",
    args0: [{ type: "input_value", name: "VALUE" }],
    args1: [
      { type: "input_value", name: "CASE1" },
      { type: "input_statement", name: "THEN1", check: "action" },
    ],
    args2: [
      { type: "input_value", name: "CASE2" },
      { type: "input_statement", name: "THEN2", check: "action" },
    ],
    args3: [
      { type: "input_value", name: "CASE3" },
      { type: "input_statement", name: "THEN3", check: "action" },
    ],
    args4: [{ type: "input_statement", name: "DEFAULT", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Evaluates the value once, then runs the first matching case or the default branch.",
  },
  {
    type: "logic_ternary",
    args0: [
      { type: "input_value", name: "CONDITION" },
      { type: "input_value", name: "WHEN_TRUE" },
      { type: "input_value", name: "WHEN_FALSE" },
    ],
    inputsInline: true,
    tooltip: "Inline condition returning one of two values depending on whether it is true.",
  },
  {
    type: "logic_is_empty",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Returns true when text has no visible characters.",
  },
  {
    type: "logic_is_defined",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Returns false only for null. Empty text, zero, and false remain defined.",
  },
  {
    type: "logic_same_type",
    args0: [
      { type: "input_value", name: "LEFT" },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    tooltip: "Returns true only when both values have the same type.",
  },
  {
    type: "logic_var_exists",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
    ],
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Checks whether a local, member, or server variable has been assigned a value.",
  },
  {
    type: "logic_list_contains",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
      { type: "input_value", name: "ITEM" },
      { type: "field_checkbox", name: "CASE_SENSITIVE", checked: false },
    ],
    inputsInline: true,
    tooltip: "Checks whether a trimmed delimited list contains the given item.",
  },
  {
    type: "logic_list_contains_value",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "input_value", name: "ITEM" },
    ],
    inputsInline: true,
    tooltip: "Checks exact value equality in a list.",
  },
  {
    type: "logic_object_has_key",
    args0: [
      { type: "input_value", name: "OBJECT" },
      { type: "input_value", name: "KEY" },
    ],
    inputsInline: true,
    tooltip: "Checks whether a field exists, even when its value is null.",
  },
  {
    type: "logic_compare",
    args0: [
      { type: "input_value", name: "LEFT" },
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["=", "equal"],
          ["≠", "not_equal"],
          ["<", "less"],
          ["≤", "less_or_equal"],
          [">", "greater"],
          ["≥", "greater_or_equal"],
          ["contains", "contains"],
          ["starts with", "starts_with"],
          ["ends with", "ends_with"],
        ],
      },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    tooltip: "Numbers compare as numbers, everything else as text. Contains ignores case.",
  },
  {
    type: "logic_regex_matches",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "PATTERN" },
    ],
    inputsInline: true,
    tooltip:
      "Checks a Rust regular expression. Invalid patterns stop the current run with an explicit error.",
  },
  {
    type: "logic_regex_is_valid",
    args0: [{ type: "input_value", name: "PATTERN" }],
    inputsInline: true,
    tooltip:
      "Checks whether a pattern is valid for the Rust regex engine without stopping the run.",
  },
  {
    type: "value_regex_find_first",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "PATTERN" },
    ],
    inputsInline: true,
    tooltip: "Returns the first full match, or empty text when none is found.",
  },
  {
    type: "value_regex_find_all",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "PATTERN" },
    ],
    inputsInline: true,
    tooltip: "Returns a list containing every full match, or an empty list when none is found.",
  },
  {
    type: "value_regex_replace",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "PATTERN" },
      { type: "input_value", name: "REPLACEMENT" },
    ],
    inputsInline: true,
    tooltip:
      "Replaces every Rust regular-expression match. Use $1, $2, or $name to reuse capture groups.",
  },
  {
    type: "value_regex_named_group",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "PATTERN" },
      { type: "input_value", name: "GROUP" },
    ],
    inputsInline: true,
    tooltip:
      "Returns one named group from the first match. Define it with Rust regex syntax, for example (?P<id>\\d+).",
  },
  {
    type: "logic_operation",
    args0: [
      { type: "input_value", name: "LEFT" },
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["and", "and"],
          ["or", "or"],
        ],
      },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    tooltip: "And is true when both conditions are; or when at least one of them is.",
  },
  {
    type: "logic_not",
    args0: [{ type: "input_value", name: "VALUE" }],
    tooltip: "True when the condition is false, and false when it is true.",
  },
  {
    type: "logic_xor",
    args0: [
      { type: "input_value", name: "LEFT" },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    tooltip: "True when exactly one input is true.",
  },
  {
    type: "logic_boolean",
    args0: [
      {
        type: "field_dropdown",
        name: "VALUE",
        options: [
          ["true", "true"],
          ["false", "false"],
        ],
      },
    ],
    tooltip: "A condition that is always true, or always false.",
  },
  {
    type: "has_role",
    args0: [{ type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" }],
    tooltip: "Whether the member who triggered this has the role.",
  },
  {
    type: "logic_has_any_role",
    args0: [{ type: "input_value", name: "ROLES" }],
    inputsInline: true,
    tooltip: "Checks whether the member has at least one role ID from a list.",
  },
  {
    type: "logic_has_all_roles",
    args0: [{ type: "input_value", name: "ROLES" }],
    inputsInline: true,
    tooltip: "Checks whether the member has every role ID from a non-empty list.",
  },
  {
    type: "has_permission",
    args0: [
      {
        type: "field_dropdown",
        name: "PERMISSION",
        options: COMMAND_PERMISSION_OPTIONS.slice(1),
      },
    ],
    tooltip:
      "True when the member running a command, button, menu, or modal holds this Discord permission (or Administrator).",
  },
  {
    type: "logic_member_is_timed_out",
    tooltip:
      "True while Discord reports an active communication timeout for the current member. False when no member context is available.",
  },
  {
    type: "value_user_account_age",
    tooltip:
      "Returns the triggering Discord account age in seconds, derived from its snowflake ID. Returns 0 when no user is available.",
  },
  {
    type: "value_member_join_age",
    tooltip:
      "Returns seconds since the member joined this server. Returns 0 when Discord did not provide member data.",
  },
  {
    type: "value_text",
    args0: [{ type: "field_input", name: "TEXT", text: "" }],
    tooltip: "Some text.",
  },
  {
    type: "value_null",
    tooltip: "An explicit missing value.",
  },
  {
    type: "value_empty_list",
    tooltip: "An empty list.",
  },
  {
    type: "value_list_of",
    inputsInline: true,
    mutator: LIST_ITEMS_MUTATOR,
    tooltip:
      "A list of the values you put in it, in order. Use + and − to add or remove a place. A number typed in a place is a number, anything else is text.",
  },
  {
    type: "value_object_of",
    inputsInline: true,
    mutator: OBJECT_ENTRIES_MUTATOR,
    tooltip:
      "An object: values that each have a name, its key. Use + and − to add or remove a key. When a key appears twice, the last value wins.",
  },
  {
    type: "value_empty_object",
    tooltip: "An empty object.",
  },
  {
    type: "value_number",
    args0: [{ type: "field_number", name: "NUM", value: 0 }],
    tooltip: "A number, whole or decimal.",
  },
  {
    type: "value_decimal",
    args0: [{ type: "field_optional_number", name: "VALUE", text: "0.0" }],
    tooltip:
      "An exact base-10 decimal. Use it for prices, percentages, and values that must not be rounded by binary floating point.",
  },
  {
    type: "value_option",
    args0: [{ type: "field_input", name: "NAME", text: "text" }],
    extensions: [NAME_EXTENSION],
    tooltip: "The value given to this slash command option, empty when it was left out.",
  },
  {
    type: "value_selected",
    tooltip: "The option value(s) or ID(s) chosen in a select menu trigger.",
  },
  {
    type: "value_modal_field",
    args0: [{ type: "field_input", name: "ID", text: "details" }],
    tooltip: "The text submitted in a modal input with this ID.",
  },
  {
    type: "value_member_roles",
    tooltip: "A list of role IDs held by the member who triggered this run.",
  },
  {
    type: "value_message_attachment_urls",
    tooltip:
      "A list of CDN URLs attached to the triggering message. It is empty when the event has no message or attachments.",
  },
  {
    type: "value_message_embeds",
    tooltip:
      "A list of embed objects from the triggering message. Use object fields such as title, description, url, author, footer, image_url, thumbnail_url, fields, color, and timestamp.",
  },
  {
    type: "value_current_context",
    args0: [
      {
        type: "field_dropdown",
        name: "FIELD",
        options: [
          ["user ID", "user_id"],
          ["user mention", "user_mention"],
          ["user tag", "user_tag"],
          ["user avatar URL", "user_avatar"],
          ["user is bot", "user_is_bot"],
          ["user created timestamp", "user_created_timestamp"],
          ["channel ID", "channel_id"],
          ["channel name", "channel_name"],
          ["channel type", "channel_type"],
          ["channel topic", "channel_topic"],
          ["channel parent ID", "channel_parent_id"],
          ["channel is NSFW", "channel_nsfw"],
          ["server ID", "server_id"],
          ["message ID", "message_id"],
          ["message content", "message_content"],
          ["message author mention", "message_author_mention"],
          ["message author ID", "message_author_id"],
          ["message author name", "message_author_name"],
          ["message author tag", "message_author_tag"],
          ["message author avatar URL", "message_author_avatar"],
          ["message jump URL", "message_jump_url"],
          ["reaction emoji", "reaction_emoji"],
          ["reaction emoji name", "reaction_emoji_name"],
          ["reaction custom emoji ID", "reaction_emoji_id"],
          ["event timestamp", "timestamp"],
        ],
      },
    ],
    tooltip:
      "A typed shortcut for a value from the current Discord event context. Reaction emoji fields are available only for reaction events; custom emoji ID is blank for Unicode emoji.",
  },
  {
    type: "logic_current_user_is_bot",
    tooltip:
      "True when the current Discord account is a bot. It is false when Discord did not provide a user object.",
  },
  {
    type: "logic_current_channel_is_nsfw",
    tooltip:
      "True when Discord supplied the current channel and marked it NSFW. It is false when that metadata is unavailable.",
  },
  {
    type: "value_target",
    args0: [
      {
        type: "field_dropdown",
        name: "FIELD",
        options: [
          ["ID", "id"],
          ["mention", "mention"],
          ["name", "name"],
          ["message content", "content"],
          ["author ID", "author_id"],
          ["author mention", "author_mention"],
        ],
      },
    ],
    tooltip: "Information about the right-clicked user or message in a context menu command.",
  },
  {
    type: "value_custom_event_payload",
    args0: [{ type: "input_value", name: "PATH" }],
    inputsInline: true,
    tooltip:
      "Reads a JSON path such as profile.rank or items[0] from the current custom event payload. Returns null when absent.",
  },
  {
    type: "value_created_task_id",
    tooltip: "The UUID of the latest dynamic task scheduled in this flow.",
  },
  {
    type: "value_webhook_payload",
    args0: [{ type: "input_value", name: "PATH" }],
    inputsInline: true,
    tooltip:
      "Reads a JSON path (e.g. order.id or items[0].sku) from the incoming webhook JSON body, or the full payload when empty. Returns null when absent.",
  },
  {
    type: "value_webhook_header",
    args0: [{ type: "input_value", name: "NAME" }],
    inputsInline: true,
    tooltip:
      "Reads an incoming webhook HTTP header (case-insensitive, e.g. x-github-event). Sensitive headers like Authorization and Cookie are redacted.",
  },
  {
    type: "value_discord_mention",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["user", "user"],
          ["channel", "channel"],
          ["role", "role"],
        ],
      },
      { type: "input_value", name: "ID" },
    ],
    inputsInline: true,
    tooltip: "Formats a valid Discord ID as a user, channel, or role mention.",
  },
  {
    type: "value_message_link",
    args0: [
      { type: "input_value", name: "GUILD_ID" },
      { type: "input_value", name: "CHANNEL_ID" },
      { type: "input_value", name: "MESSAGE_ID" },
    ],
    inputsInline: true,
    tooltip: "Builds a Discord message URL from valid guild, channel, and message IDs.",
  },
  {
    type: "value_random",
    args0: [
      { type: "input_value", name: "MIN" },
      { type: "input_value", name: "MAX" },
    ],
    inputsInline: true,
    tooltip: "A whole number between the two, both included.",
  },
  {
    type: "value_generate_uuid",
    tooltip:
      "Generates a random UUID v4 for correlation and record identifiers, not a stored secret.",
  },
  {
    type: "value_math",
    args0: [
      { type: "input_value", name: "LEFT" },
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["+", "add"],
          ["−", "subtract"],
          ["×", "multiply"],
          ["÷", "divide"],
          ["mod", "modulo"],
        ],
      },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    tooltip:
      "Whole numbers give a whole result: 7 / 2 is 3. With a decimal, such as 1.5, the result is an exact decimal.",
  },
  {
    type: "value_number_unary",
    args0: [
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["absolute value", "abs"],
          ["round", "round"],
          ["round down", "floor"],
          ["round up", "ceil"],
          ["square root", "sqrt"],
          ["natural log", "log"],
        ],
      },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip:
      "An exact decimal numeric operation. Square root needs a non-negative value; log needs a positive value.",
  },
  {
    type: "value_number_binary",
    args0: [
      { type: "input_value", name: "LEFT" },
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["to the power of", "power"],
          ["minimum with", "min"],
          ["maximum with", "max"],
          ["as % of", "percentage"],
          ["% of", "percent_of"],
        ],
      },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    tooltip:
      "Exact decimal operation. “A as % of B” returns A / B × 100; “A % of B” returns A × B / 100.",
  },
  {
    type: "value_clamp",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "MIN" },
      { type: "input_value", name: "MAX" },
    ],
    inputsInline: true,
    tooltip: "Keeps a number within the two bounds, regardless of their order.",
  },
  {
    type: "value_map_range",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "FROM_MIN" },
      { type: "input_value", name: "FROM_MAX" },
      { type: "input_value", name: "TO_MIN" },
      { type: "input_value", name: "TO_MAX" },
    ],
    inputsInline: true,
    tooltip: "Linearly converts a number from one range to another.",
  },
  {
    type: "value_random_decimal",
    args0: [
      { type: "input_value", name: "MIN" },
      { type: "input_value", name: "MAX" },
    ],
    inputsInline: true,
    tooltip: "Picks an exact decimal with up to six fractional digits, including both bounds.",
  },
  {
    type: "logic_number_test",
    args0: [
      {
        type: "field_dropdown",
        name: "TEST",
        options: [
          ["is even", "even"],
          ["is odd", "odd"],
          ["is a number", "number"],
        ],
      },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    tooltip: "Tests a value without changing it. Even and odd require a whole number.",
  },
  {
    type: "logic_between",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "MIN" },
      { type: "input_value", name: "MAX" },
      { type: "field_checkbox", name: "INCLUSIVE", checked: true },
    ],
    inputsInline: true,
    tooltip: "True when a numeric value lies inside the bounds.",
  },
  {
    type: "logic_is_discord_id",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "True for a raw non-zero Discord snowflake ID (17 to 20 digits), not a mention.",
  },
  {
    type: "logic_is_email",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Checks a practical email-address shape without sending a verification email.",
  },
  {
    type: "logic_is_url",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    tooltip: "Checks an absolute HTTP or HTTPS URL without making a network request.",
  },
];
