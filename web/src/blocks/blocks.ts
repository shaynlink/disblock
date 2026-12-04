import * as Blockly from "blockly";
import { registerColorField } from "./colorField.ts";
import { registerDiscordPickerField } from "./discordPicker.ts";
import { registerMultilineField } from "./multilineField.ts";

// The design system's `block-*` tokens: every colour keeps white labels at 4.5:1 or more.
const TRIGGER_COLOUR = "#5450d6";
const OPTION_COLOUR = "#c2337a";
const ACTION_COLOUR = "#1b7f45";
const EMBED_COLOUR = "#2b63d9";
const COMPONENT_COLOUR = "#c25412";
const THREAD_COLOUR = "#0f7f78";
const ROLE_COLOUR = "#9a6100";
const MODERATION_COLOUR = "#cc3333";
const LOGIC_COLOUR = "#1873b8";
const VALUE_COLOUR = "#0c7a86";
const VARIABLE_COLOUR = "#8b45c7";
const FLOW_COLOUR = "#5c6570";

const PLACEHOLDERS =
  "Placeholders: {user}, {user.name}, {user.id}, {channel}, {channel.name}, {role}, {role.id}, {role.name}, {created.channel}, {created.channel.id}, {created.role}, {created.role.id}, {created.invite.url}, {created.invite.code}, {created.event.id}, {created.webhook.id}, {http.status}, {http.ok}, {http.body}, {http.json.PATH}, {message.id}, {server.id}, {event.id}, {event.name}, {event.description}, {audit.action}, {audit.target_id}, {audit.reason}, {stage.topic}, {expression.count}, {emoji}, {option.NAME}, {selected}, {modal.ID}, {target}, {target.id}, {var:NAME}, {member:NAME}, {server:NAME}";
const NAME_EXTENSION = "disblock_name_field";
const SUBCOMMAND_EXTENSION = "disblock_subcommand_fields";
const VARIABLE_EXTENSION = "disblock_variable_field";

const SCOPES = [
  ["this run's", "local"],
  ["member's", "member"],
  ["server's", "server"],
];

const HTTP_METHODS = [
  ["GET", "get"],
  ["POST", "post"],
  ["PUT", "put"],
  ["PATCH", "patch"],
  ["DELETE", "delete"],
];

const ARCHIVE_DURATIONS = [
  ["1 hour", "60"],
  ["24 hours", "1440"],
  ["3 days", "4320"],
  ["1 week", "10080"],
];

/**
 * Variable names: lowercase letters, digits and `_`, 32 characters at most. Accented letters
 * keep their base letter, and spaces, dashes and apostrophes become `_`.
 */
export function sanitizeVariable(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .replace(/[\s'’-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 32);
}

/** Discord names: lowercase letters, digits, `-` and `_`, 32 characters at most. */
export function sanitizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 32);
}

const COMMAND_PERMISSION_OPTIONS = [
  ["Everyone", "EVERYONE"],
  ["Manage Messages", "MANAGE_MESSAGES"],
  ["Kick Members", "KICK_MEMBERS"],
  ["Ban Members", "BAN_MEMBERS"],
  ["Moderate Members (Timeout)", "MODERATE_MEMBERS"],
  ["Manage Channels", "MANAGE_CHANNELS"],
  ["Manage Roles", "MANAGE_ROLES"],
  ["Manage Server", "MANAGE_GUILD"],
  ["Administrator", "ADMINISTRATOR"],
] as const;

const definitions = [
  {
    type: "slash_command",
    message0: "when /%1 is used",
    args0: [{ type: "field_input", name: "NAME", text: "hello" }],
    message1: "description %1",
    args1: [{ type: "field_input", name: "DESCRIPTION", text: "Say hello" }],
    message2: "who can run %1",
    args2: [{ type: "field_dropdown", name: "PERMISSION", options: COMMAND_PERMISSION_OPTIONS }],
    message3: "options %1",
    args3: [{ type: "input_statement", name: "OPTIONS", check: "option" }],
    message4: "do %1",
    args4: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    extensions: [NAME_EXTENSION],
    tooltip:
      "A slash command members can type in your server. Restrict 'who can run' to hide it from non-staff by default.",
  },
  {
    type: "slash_subcommand",
    message0: "when /%1 group %2 subcommand %3 is used",
    args0: [
      { type: "field_input", name: "COMMAND", text: "admin" },
      { type: "field_input", name: "GROUP", text: "" },
      { type: "field_input", name: "SUBCOMMAND", text: "warn" },
    ],
    message1: "description %1",
    args1: [{ type: "field_input", name: "DESCRIPTION", text: "Run a subcommand" }],
    message2: "options %1",
    args2: [{ type: "input_statement", name: "OPTIONS", check: "option" }],
    message3: "do %1",
    args3: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    extensions: [SUBCOMMAND_EXTENSION],
    tooltip:
      "A slash subcommand (leave group blank for /command subcommand, or set group for /command group subcommand).",
  },
  {
    type: "user_command",
    message0: "when user menu %1 is used",
    args0: [{ type: "field_input", name: "NAME", text: "Inspect User" }],
    message1: "who can run %1",
    args1: [{ type: "field_dropdown", name: "PERMISSION", options: COMMAND_PERMISSION_OPTIONS }],
    message2: "do %1",
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Appears when right-clicking a user → Apps. Use {target}, {target.id}, or {target.name}.",
  },
  {
    type: "message_command",
    message0: "when message menu %1 is used",
    args0: [{ type: "field_input", name: "NAME", text: "Bookmark Message" }],
    message1: "who can run %1",
    args1: [{ type: "field_dropdown", name: "PERMISSION", options: COMMAND_PERMISSION_OPTIONS }],
    message2: "do %1",
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Appears when right-clicking a message → Apps. Use {target.id}, {target.content}, {target.author}, or {target.author.id}.",
  },
  {
    type: "modal_submit",
    message0: "when modal ID %1 is submitted",
    args0: [{ type: "field_input", name: "ID", text: "feedback_modal" }],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when someone submits a modal opened with 'open modal'. Read inputs with {modal.ID}.",
  },
  {
    type: "member_join",
    message0: "when a member joins",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when someone joins a server. Needs the Server Members intent.",
  },
  {
    type: "member_leave",
    message0: "when a member leaves",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when someone leaves a server. Needs the Server Members intent.",
  },
  {
    type: "member_update",
    message0: "when a member's roles or profile update",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a member's roles or nickname change. Needs the Server Members intent.",
  },
  {
    type: "member_ban",
    message0: "when a member is banned",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a user is banned from a server. Use {user} and {user.id}.",
  },
  {
    type: "member_unban",
    message0: "when a user is unbanned",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a user is unbanned from a server. Use {user} and {user.id}.",
  },
  {
    type: "message_contains",
    message0: "when a message contains %1",
    args0: [{ type: "field_input", name: "PATTERN", text: "ping" }],
    message1: "match case %1",
    args1: [{ type: "field_checkbox", name: "CASE_SENSITIVE", checked: false }],
    message2: "do %1",
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a message contains this text. Needs the Message Content intent.",
  },
  {
    type: "message_edit",
    message0: "when a message is edited",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when a message is edited. Needs the Message Content intent. Use {message.content} and {channel}.",
  },
  {
    type: "message_delete",
    message0: "when a message is deleted",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a message is deleted in a channel. Use {message.id} and {channel}.",
  },
  {
    type: "reaction_add",
    message0: "when reaction %1 is added",
    args0: [{ type: "field_input", name: "EMOJI", text: "" }],
    message1: "on message ID %1",
    args1: [{ type: "field_input", name: "MESSAGE_ID", text: "" }],
    message2: "do %1",
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when someone reacts to a message. Leave emoji or message ID blank to match any. Use {emoji} and {message.id}.",
  },
  {
    type: "reaction_remove",
    message0: "when reaction %1 is removed",
    args0: [{ type: "field_input", name: "EMOJI", text: "" }],
    message1: "on message ID %1",
    args1: [{ type: "field_input", name: "MESSAGE_ID", text: "" }],
    message2: "do %1",
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when someone removes a reaction. Leave emoji or message ID blank to match any. Use {emoji} and {message.id}.",
  },
  {
    type: "thread_create",
    message0: "when a thread is created",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a new thread or forum post is created. Use {thread.name} and {channel}.",
  },
  {
    type: "channel_create",
    message0: "when a channel is created",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when a server channel is created. Use {channel}, {channel.id}, and {channel.name}.",
  },
  {
    type: "channel_delete",
    message0: "when a channel is deleted",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a server channel is deleted. Use {channel.name} and {channel.id}.",
  },
  {
    type: "role_create",
    message0: "when a role is created",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a server role is created. Use {role}, {role.id}, and {role.name}.",
  },
  {
    type: "role_delete",
    message0: "when a role is deleted",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a server role is deleted. Use {role.id}.",
  },
  {
    type: "invite_create",
    message0: "when an invite is created",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when an invite link is created. Use {invite.code}, {user}, and {channel}.",
  },
  {
    type: "invite_delete",
    message0: "when an invite is deleted",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when an invite link expires or is revoked. Use {invite.code} and {channel}.",
  },
  {
    type: "guild_scheduled_event",
    message0: "when a scheduled event is %1",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["created", "create"],
          ["updated", "update"],
          ["deleted", "delete"],
          ["joined by a member", "user_add"],
          ["left by a member", "user_remove"],
        ],
      },
    ],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs for Discord server scheduled-event changes. Use {event.id}, {event.name}, and {event.description}; subscriber events also provide {user}.",
  },
  {
    type: "audit_log_entry_create",
    message0: "when an audit log entry is created",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when Discord writes a server audit log entry (requires View Audit Log permission). Use {audit.action}, {audit.target_id}, {audit.reason}, and {user}.",
  },
  {
    type: "stage_instance_event",
    message0: "when a Stage instance is %1",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["started", "create"],
          ["updated", "update"],
          ["ended", "delete"],
        ],
      },
    ],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when a Stage live session starts, changes topic, or ends. Use {stage.topic}, {channel}, and {channel.id}.",
  },
  {
    type: "webhooks_update",
    message0: "when channel webhooks are updated",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when webhooks in a channel are created, edited, or deleted. Use {channel} and {channel.id}.",
  },
  {
    type: "guild_expressions_update",
    message0: "when server %1 are updated",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["custom emojis", "emojis"],
          ["stickers", "stickers"],
        ],
      },
    ],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when custom emojis or stickers are modified. Use {expression.count}.",
  },
  {
    type: "automod_execution",
    message0: "when AutoMod runs (rule ID %1)",
    args0: [{ type: "field_input", name: "RULE_ID", text: "" }],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when Discord AutoMod blocks or flags content. Leave rule ID blank for any rule. Use {automod.keyword}, {automod.rule_id}, {user}.",
  },
  {
    type: "poll_vote_add",
    message0: "when someone votes on a poll",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a member votes on a poll. Use {user}, {poll.answer_id}, {message.id}.",
  },
  {
    type: "poll_vote_remove",
    message0: "when someone unvotes a poll",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when a member removes a poll vote. Use {user}, {poll.answer_id}, {message.id}.",
  },
  {
    type: "voice_state_update",
    message0: "when voice state changes",
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when a member joins, leaves, or switches a voice channel. Use {user} and {channel}.",
  },
  {
    type: "button_click",
    message0: "when button ID %1 is clicked",
    args0: [{ type: "field_input", name: "ID", text: "verify" }],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip: "Runs when someone clicks a button with this ID.",
  },
  {
    type: "select_menu_trigger",
    message0: "when select menu ID %1 is chosen",
    args0: [{ type: "field_input", name: "ID", text: "menu" }],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs when someone picks an option or member/role/channel from a select menu with this ID. Use {selected} or the selected value block.",
  },
  {
    type: "schedule",
    message0: "every %1 %2",
    args0: [
      { type: "field_number", name: "INTERVAL", value: 1, min: 1, max: 43200, precision: 1 },
      {
        type: "field_dropdown",
        name: "UNIT",
        options: [
          ["minutes", "minutes"],
          ["hours", "hours"],
          ["days", "days"],
        ],
      },
    ],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: TRIGGER_COLOUR,
    tooltip:
      "Runs automatically at a fixed interval while the bot is online (1 minute to 30 days).",
  },
  {
    type: "command_option",
    message0: "option %1 %2 required %3",
    args0: [
      { type: "field_input", name: "NAME", text: "text" },
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["text", "string"],
          ["number", "integer"],
          ["decimal number", "number"],
          ["yes / no", "boolean"],
          ["member", "user"],
          ["channel", "channel"],
          ["role", "role"],
          ["member or role", "mentionable"],
          ["attachment", "attachment"],
        ],
      },
      { type: "field_checkbox", name: "REQUIRED", checked: true },
    ],
    message1: "description %1 autocomplete %2",
    args1: [
      { type: "field_input", name: "DESCRIPTION", text: "Some text" },
      { type: "field_input", name: "AUTOCOMPLETE", text: "" },
    ],
    message2: "choices %1",
    args2: [{ type: "input_statement", name: "CHOICES", check: "option_choice" }],
    message3: "minimum %1 maximum %2",
    args3: [
      { type: "field_input", name: "MIN_VALUE", text: "" },
      { type: "field_input", name: "MAX_VALUE", text: "" },
    ],
    message4: "min length %1 max length %2",
    args4: [
      { type: "field_input", name: "MIN_LENGTH", text: "" },
      { type: "field_input", name: "MAX_LENGTH", text: "" },
    ],
    message5: "channel types %1 attachment types %2",
    args5: [
      { type: "field_input", name: "CHANNEL_TYPES", text: "" },
      { type: "field_input", name: "FILE_TYPES", text: "" },
    ],
    previousStatement: "option",
    nextStatement: "option",
    colour: OPTION_COLOUR,
    extensions: [NAME_EXTENSION],
    tooltip:
      "Use its value in messages with {option.NAME}. Add fixed choices or comma-separated autocomplete suggestions. Bounds apply to number and text options; channel and attachment filters are comma-separated (for example text,forum or image,.pdf).",
  },
  {
    type: "command_option_choice",
    message0: "choice label %1 value %2",
    args0: [
      { type: "field_input", name: "NAME", text: "Option A" },
      { type: "field_input", name: "VALUE", text: "a" },
    ],
    previousStatement: "option_choice",
    nextStatement: "option_choice",
    colour: OPTION_COLOUR,
    tooltip: "A fixed choice shown to users for text, number, or decimal options.",
  },
  {
    type: "reply",
    message0: "reply %1",
    args0: [
      { type: "field_multiline_text", name: "CONTENT", text: "Hello {user}!", maxLength: 2000 },
    ],
    message1: "only visible to them %1",
    args1: [{ type: "field_checkbox", name: "EPHEMERAL", checked: false }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: `Answer the command or the message. ${PLACEHOLDERS}`,
  },
  {
    type: "reply_rich",
    message0: "reply with rich message %1",
    args0: [{ type: "field_multiline_text", name: "CONTENT", text: "", maxLength: 2000 }],
    message1: "only visible to them %1",
    args1: [{ type: "field_checkbox", name: "EPHEMERAL", checked: false }],
    message2: "embeds %1",
    args2: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    message3: "buttons & menus %1",
    args3: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    message4: "poll %1",
    args4: [{ type: "input_statement", name: "POLL", check: "poll" }],
    message5: "files %1",
    args5: [{ type: "input_statement", name: "ATTACHMENTS", check: "attachment" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: `Answer with optional text, embeds, buttons, select menus, poll, and files. ${PLACEHOLDERS}`,
  },
  {
    type: "send_message",
    message0: "send %1",
    args0: [
      { type: "field_multiline_text", name: "CONTENT", text: "Welcome {user}!", maxLength: 2000 },
    ],
    message1: "in channel %1",
    args1: [{ type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: `Pick a channel from your server or enter an ID / {template}. ${PLACEHOLDERS}`,
  },
  {
    type: "send_rich_message",
    message0: "send rich message %1",
    args0: [{ type: "field_multiline_text", name: "CONTENT", text: "", maxLength: 2000 }],
    message1: "in channel %1 reply to ID %2",
    args1: [
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
      { type: "field_input", name: "REPLY_TO", text: "" },
    ],
    message2: "embeds %1",
    args2: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    message3: "buttons & menus %1",
    args3: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    message4: "poll %1",
    args4: [{ type: "input_statement", name: "POLL", check: "poll" }],
    message5: "files %1",
    args5: [{ type: "input_statement", name: "ATTACHMENTS", check: "attachment" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: `Send a rich message with optional text, embeds, buttons, menus, poll, files, or targeted reply ID. ${PLACEHOLDERS}`,
  },
  {
    type: "update_message",
    message0: "update clicked message %1",
    args0: [{ type: "field_multiline_text", name: "CONTENT", text: "", maxLength: 2000 }],
    message1: "embeds %1",
    args1: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    message2: "buttons & menus %1",
    args2: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: `Edit the message whose button or menu was clicked. Leave text and embeds empty to only update buttons and menus. ${PLACEHOLDERS}`,
  },
  {
    type: "message_poll",
    message0: "poll %1 duration %2 hours multiselect %3",
    args0: [
      { type: "field_input", name: "QUESTION", text: "What should we do?" },
      { type: "field_number", name: "DURATION", value: 24, min: 1, max: 768, precision: 1 },
      { type: "field_checkbox", name: "MULTISELECT", checked: false },
    ],
    message1: "answers %1",
    args1: [{ type: "input_statement", name: "ANSWERS", check: "poll_answer" }],
    previousStatement: "poll",
    colour: ACTION_COLOUR,
    tooltip: "Attach a native Discord poll (1 to 10 answers, up to 32 days).",
  },
  {
    type: "poll_answer",
    message0: "answer %1 emoji %2",
    args0: [
      { type: "field_input", name: "TEXT", text: "Yes" },
      { type: "field_input", name: "EMOJI", text: "" },
    ],
    previousStatement: "poll_answer",
    nextStatement: "poll_answer",
    colour: ACTION_COLOUR,
    tooltip: "One option in a Discord poll (up to 55 characters).",
  },
  {
    type: "message_attachment",
    message0: "file %1 content %2",
    args0: [
      { type: "field_input", name: "FILENAME", text: "summary.txt" },
      { type: "field_input", name: "CONTENT", text: "Report for {user.name}" },
    ],
    previousStatement: "attachment",
    nextStatement: "attachment",
    colour: ACTION_COLOUR,
    tooltip: `Attach a generated text/JSON/CSV file to the message. ${PLACEHOLDERS}`,
  },
  {
    type: "pin_message",
    message0: "pin message %1 in channel %2",
    args0: [
      { type: "field_input", name: "MESSAGE_ID", text: "{message.id}" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: "Pins a message in a channel. Needs Manage Messages.",
  },
  {
    type: "edit_message",
    message0: "edit message %1 in channel %2 with text %3",
    args0: [
      { type: "field_input", name: "MESSAGE_ID", text: "{message.id}" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_multiline_text", name: "CONTENT", text: "Updated message", maxLength: 2000 },
    ],
    message1: "embeds %1",
    args1: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    message2: "buttons / menus %1",
    args2: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: `Edits one of the bot's existing messages by ID. ${PLACEHOLDERS}`,
  },
  {
    type: "delete_message_by_id",
    message0: "delete message %1 in channel %2 reason %3",
    args0: [
      { type: "field_input", name: "MESSAGE_ID", text: "{message.id}" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: "Deletes any message by channel ID and message ID.",
  },
  {
    type: "clear_reactions",
    message0: "clear reactions on message %1 in channel %2 emoji %3",
    args0: [
      { type: "field_input", name: "MESSAGE_ID", text: "{message.id}" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_input", name: "EMOJI", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: "Clears all reactions from a message, or only one emoji if specified.",
  },
  {
    type: "end_poll",
    message0: "end poll on message %1 in channel %2",
    args0: [
      { type: "field_input", name: "MESSAGE_ID", text: "{message.id}" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: "Ends a native Discord poll immediately.",
  },
  {
    type: "create_invite",
    message0: "create invite for %1 max age (sec) %2 max uses %3 temporary %4 reason %5",
    args0: [
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      {
        type: "field_number",
        name: "MAX_AGE_SECONDS",
        value: 86400,
        min: 0,
        max: 604800,
        precision: 1,
      },
      { type: "field_number", name: "MAX_USES", value: 0, min: 0, max: 100, precision: 1 },
      { type: "field_checkbox", name: "TEMPORARY", checked: false },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip:
      "Creates a channel invite (0 = unlimited). Use {created.invite.url} or {created.invite.code} in later blocks.",
  },
  {
    type: "delete_invite",
    message0: "delete invite %1 reason %2",
    args0: [
      { type: "field_input", name: "CODE", text: "{invite.code}" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip:
      "Revokes a server invite by its code (supports {invite.code} and {created.invite.code}).",
  },
  {
    type: "create_scheduled_event",
    message0: "create scheduled event %1 at %2 in %3 min for %4 min",
    args0: [
      { type: "field_input", name: "NAME", text: "Community Event" },
      { type: "field_input", name: "LOCATION", text: "Discord Stage" },
      {
        type: "field_number",
        name: "STARTS_IN_MINUTES",
        value: 60,
        min: 1,
        max: 43200,
        precision: 1,
      },
      {
        type: "field_number",
        name: "DURATION_MINUTES",
        value: 60,
        min: 1,
        max: 43200,
        precision: 1,
      },
    ],
    message1: "description %1 reason %2",
    args1: [
      { type: "field_input", name: "DESCRIPTION", text: "" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Creates an external scheduled event. Use {created.event.id} in later blocks.",
  },
  {
    type: "delete_scheduled_event",
    message0: "delete scheduled event %1 reason %2",
    args0: [
      { type: "field_input", name: "EVENT_ID", text: "{event.id}" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Deletes a scheduled event (supports {event.id} and {created.event.id}).",
  },
  {
    type: "create_webhook",
    message0: "create webhook named %1 in channel %2 reason %3",
    args0: [
      { type: "field_input", name: "NAME", text: "Relay" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Creates a channel webhook and exposes its ID as {created.webhook.id}.",
  },
  {
    type: "execute_webhook",
    message0: "send webhook %1 message %2",
    args0: [
      { type: "field_input", name: "WEBHOOK_ID", text: "{created.webhook.id}" },
      {
        type: "field_multiline_text",
        name: "CONTENT",
        text: "Update from {user}",
        maxLength: 2000,
      },
    ],
    message1: "as name %1 avatar URL %2 thread ID %3",
    args1: [
      { type: "field_input", name: "USERNAME", text: "" },
      { type: "field_input", name: "AVATAR_URL", text: "" },
      { type: "field_input", name: "THREAD_ID", text: "" },
    ],
    message2: "embeds %1",
    args2: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: `Posts a message through a webhook on this server (supports {created.webhook.id} and optional thread ID such as {created.channel.id}). ${PLACEHOLDERS}`,
  },
  {
    type: "delete_webhook",
    message0: "delete webhook %1 reason %2",
    args0: [
      { type: "field_input", name: "WEBHOOK_ID", text: "{created.webhook.id}" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Deletes a webhook belonging to this server (supports {created.webhook.id}).",
  },
  {
    type: "create_stage_instance",
    message0: "start Stage in channel %1 topic %2 reason %3",
    args0: [
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_input", name: "TOPIC", text: "Community Town Hall" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Starts a live Stage instance in a Stage channel (topic up to 120 characters).",
  },
  {
    type: "update_stage_instance",
    message0: "update Stage in channel %1 topic %2 reason %3",
    args0: [
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_input", name: "TOPIC", text: "Live Q&A" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Updates the topic of an active Stage instance.",
  },
  {
    type: "delete_stage_instance",
    message0: "end Stage in channel %1 reason %2",
    args0: [
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Ends the active Stage instance in a Stage channel.",
  },
  {
    type: "update_channel",
    message0: "update channel %1 name %2 topic %3",
    args0: [
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_input", name: "NAME", text: "" },
      { type: "field_input", name: "TOPIC", text: "" },
    ],
    message1: "slowmode %1 %2 sec reason %3",
    args1: [
      {
        type: "field_dropdown",
        name: "SLOWMODE_MODE",
        options: [
          ["keep", "keep"],
          ["set to", "set"],
        ],
      },
      {
        type: "field_number",
        name: "SLOWMODE_SECONDS",
        value: 0,
        min: 0,
        max: 21600,
        precision: 1,
      },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip:
      "Updates a channel's name, topic, or slowmode delay (leave name/topic blank or slowmode as keep to preserve them).",
  },
  {
    type: "trigger_typing",
    message0: "show typing indicator in channel %1",
    args0: [
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: "Shows the bot typing indicator in a channel for ~10 seconds.",
  },
  {
    type: "unpin_message",
    message0: "unpin message %1 in channel %2",
    args0: [
      { type: "field_input", name: "MESSAGE_ID", text: "{message.id}" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: "Unpins a message in a channel. Needs Manage Messages.",
  },
  {
    type: "publish_message",
    message0: "publish announcement %1 in channel %2",
    args0: [
      { type: "field_input", name: "MESSAGE_ID", text: "{message.id}" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: "Crossposts an announcement channel message to following servers.",
  },
  {
    type: "bulk_delete_messages",
    message0: "bulk delete last %1 messages in channel %2",
    args0: [
      { type: "field_number", name: "COUNT", value: 10, min: 2, max: 100, precision: 1 },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip: "Deletes 2 to 100 recent messages (under 14 days old). Needs Manage Messages.",
  },
  {
    type: "create_thread_from_message",
    message0: "start thread %1 on message archive %2",
    args0: [
      { type: "field_input", name: "NAME", text: "Discussion" },
      { type: "field_dropdown", name: "ARCHIVE", options: ARCHIVE_DURATIONS },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Starts a public thread on the triggering or right-clicked message.",
  },
  {
    type: "create_thread",
    message0: "create thread %1 in channel %2",
    args0: [
      { type: "field_input", name: "NAME", text: "New thread" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    message1: "private %1 archive %2",
    args1: [
      { type: "field_checkbox", name: "PRIVATE", checked: false },
      { type: "field_dropdown", name: "ARCHIVE", options: ARCHIVE_DURATIONS },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Creates a public or private thread inside a text or announcement channel.",
  },
  {
    type: "create_forum_post",
    message0: "create forum post %1 in channel %2",
    args0: [
      { type: "field_input", name: "TITLE", text: "New topic" },
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
    ],
    message1: "message %1",
    args1: [{ type: "field_input", name: "CONTENT", text: "Started by {user}" }],
    message2: "embeds %1",
    args2: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Creates a new post in a forum or media channel.",
  },
  {
    type: "join_thread",
    message0: "join thread %1",
    args0: [
      {
        type: "field_discord_resource",
        name: "THREAD_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Makes the bot join the thread.",
  },
  {
    type: "create_channel",
    message0: "create %1 channel named %2 in category %3 topic %4 slowmode %5 sec",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["text", "text"],
          ["voice", "voice"],
          ["announcement", "announcement"],
          ["forum", "forum"],
          ["category", "category"],
        ],
      },
      { type: "field_input", name: "NAME", text: "ticket-{user.name}" },
      {
        type: "field_discord_resource",
        name: "CATEGORY_ID",
        text: "",
        resource: "channel",
      },
      { type: "field_input", name: "TOPIC", text: "" },
      {
        type: "field_number",
        name: "SLOWMODE_SECONDS",
        value: 0,
        min: 0,
        max: 21600,
        precision: 1,
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip:
      "Creates a new channel in the server. Leave category or topic blank if optional. Use {created.channel.id} or {created.channel} in later blocks.",
  },
  {
    type: "delete_channel",
    message0: "delete channel %1 reason %2",
    args0: [
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Deletes a channel or thread (supports {created.channel.id}).",
  },
  {
    type: "set_channel_permission",
    message0: "in channel %1 set %2 %3 permission to %4",
    args0: [
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{created.channel.id}",
        resource: "channel",
      },
      {
        type: "field_dropdown",
        name: "TARGET_KIND",
        options: [
          ["role", "role"],
          ["member", "member"],
        ],
      },
      {
        type: "field_discord_resource",
        name: "TARGET_ID",
        text: "{user.id}",
        resource: "role",
      },
      {
        type: "field_dropdown",
        name: "PRESET",
        options: [
          ["allow view & send", "allow_view_send"],
          ["deny view (hide)", "deny_view"],
          ["deny send (read-only)", "deny_send"],
          ["allow voice", "allow_voice"],
          ["deny voice", "deny_voice"],
          ["reset override", "reset"],
        ],
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Applies or resets a permission override for a role or member on a channel.",
  },
  {
    type: "update_thread",
    message0: "update thread %1 rename to %2 archive %3 lock %4",
    args0: [
      {
        type: "field_discord_resource",
        name: "THREAD_ID",
        text: "{channel.id}",
        resource: "channel",
      },
      { type: "field_input", name: "NAME", text: "" },
      {
        type: "field_dropdown",
        name: "ARCHIVED",
        options: [
          ["keep", "keep"],
          ["archive", "true"],
          ["unarchive", "false"],
        ],
      },
      {
        type: "field_dropdown",
        name: "LOCKED",
        options: [
          ["keep", "keep"],
          ["lock", "true"],
          ["unlock", "false"],
        ],
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Updates a thread's name, archived status, or lock state.",
  },
  {
    type: "add_thread_member",
    message0: "add member %1 to thread %2",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
      {
        type: "field_discord_resource",
        name: "THREAD_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Adds a member to a thread.",
  },
  {
    type: "remove_thread_member",
    message0: "remove member %1 from thread %2",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
      {
        type: "field_discord_resource",
        name: "THREAD_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: THREAD_COLOUR,
    tooltip: "Removes a member from a thread.",
  },
  {
    type: "embed",
    message0: "embed title %1",
    args0: [{ type: "field_input", name: "TITLE", text: "Title" }],
    message1: "description %1",
    args1: [
      { type: "field_multiline_text", name: "DESCRIPTION", text: "Message text", maxLength: 4096 },
    ],
    message2: "color %1 timestamp %2",
    args2: [
      { type: "field_hex_color", name: "COLOR", text: "#5865F2" },
      { type: "field_checkbox", name: "TIMESTAMP", checked: false },
    ],
    message3: "extras %1",
    args3: [{ type: "input_statement", name: "PARTS", check: "embed_part" }],
    previousStatement: "embed",
    nextStatement: "embed",
    colour: EMBED_COLOUR,
    tooltip: `A rich Discord embed card. Color is a hex code like #5865F2. ${PLACEHOLDERS}`,
  },
  {
    type: "embed_field",
    message0: "field %1 value %2 inline %3",
    args0: [
      { type: "field_input", name: "NAME", text: "Field" },
      { type: "field_multiline_text", name: "VALUE", text: "Value", maxLength: 1024 },
      { type: "field_checkbox", name: "INLINE", checked: false },
    ],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    colour: EMBED_COLOUR,
    tooltip: `Add a field to the embed (up to 25). ${PLACEHOLDERS}`,
  },
  {
    type: "embed_author",
    message0: "author %1 icon URL %2",
    args0: [
      { type: "field_input", name: "NAME", text: "{user.name}" },
      { type: "field_input", name: "ICON_URL", text: "" },
    ],
    message1: "link URL %1",
    args1: [{ type: "field_input", name: "URL", text: "" }],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    colour: EMBED_COLOUR,
    tooltip: `Set the author header of the embed. ${PLACEHOLDERS}`,
  },
  {
    type: "embed_footer",
    message0: "footer %1 icon URL %2",
    args0: [
      { type: "field_input", name: "TEXT", text: "Footer" },
      { type: "field_input", name: "ICON_URL", text: "" },
    ],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    colour: EMBED_COLOUR,
    tooltip: `Set the footer text of the embed. ${PLACEHOLDERS}`,
  },
  {
    type: "embed_image",
    message0: "image URL %1",
    args0: [{ type: "field_input", name: "URL", text: "" }],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    colour: EMBED_COLOUR,
    tooltip: "Large image shown at the bottom of the embed (http:// or https://).",
  },
  {
    type: "embed_thumbnail",
    message0: "thumbnail URL %1",
    args0: [{ type: "field_input", name: "URL", text: "" }],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    colour: EMBED_COLOUR,
    tooltip: "Small image shown at the top-right of the embed (http:// or https://).",
  },
  {
    type: "embed_url",
    message0: "title URL %1",
    args0: [{ type: "field_input", name: "URL", text: "" }],
    previousStatement: "embed_part",
    nextStatement: "embed_part",
    colour: EMBED_COLOUR,
    tooltip: "Makes the embed title a clickable link (http:// or https://).",
  },
  {
    type: "component_button",
    message0: "button %1 style %2 ID %3",
    args0: [
      { type: "field_input", name: "LABEL", text: "Click me" },
      {
        type: "field_dropdown",
        name: "STYLE",
        options: [
          ["blue", "primary"],
          ["grey", "secondary"],
          ["green", "success"],
          ["red", "danger"],
        ],
      },
      { type: "field_input", name: "ID", text: "verify" },
    ],
    message1: "emoji %1 disabled %2",
    args1: [
      { type: "field_input", name: "EMOJI", text: "" },
      { type: "field_checkbox", name: "DISABLED", checked: false },
    ],
    previousStatement: "component",
    nextStatement: "component",
    colour: COMPONENT_COLOUR,
    tooltip: `An interactive button. Handle clicks with "when button ID ... is clicked". ${PLACEHOLDERS}`,
  },
  {
    type: "component_link_button",
    message0: "link button %1 URL %2",
    args0: [
      { type: "field_input", name: "LABEL", text: "Open link" },
      { type: "field_input", name: "URL", text: "https://example.com" },
    ],
    message1: "emoji %1 disabled %2",
    args1: [
      { type: "field_input", name: "EMOJI", text: "" },
      { type: "field_checkbox", name: "DISABLED", checked: false },
    ],
    previousStatement: "component",
    nextStatement: "component",
    colour: COMPONENT_COLOUR,
    tooltip: `Opens a web URL when clicked (does not trigger the bot). ${PLACEHOLDERS}`,
  },
  {
    type: "component_select_menu",
    message0: "select menu ID %1 placeholder %2",
    args0: [
      { type: "field_input", name: "ID", text: "menu" },
      { type: "field_input", name: "PLACEHOLDER", text: "Choose an option…" },
    ],
    message1: "min %1 max %2 disabled %3",
    args1: [
      { type: "field_number", name: "MIN", value: 1, min: 1, max: 25, precision: 1 },
      { type: "field_number", name: "MAX", value: 1, min: 1, max: 25, precision: 1 },
      { type: "field_checkbox", name: "DISABLED", checked: false },
    ],
    message2: "options %1",
    args2: [{ type: "input_statement", name: "OPTIONS", check: "select_option" }],
    previousStatement: "component",
    nextStatement: "component",
    colour: COMPONENT_COLOUR,
    tooltip: `A dropdown menu (up to 25 options). Handle choices with "when select menu ID ... is chosen". ${PLACEHOLDERS}`,
  },
  {
    type: "component_entity_select_menu",
    message0: "Discord %1 menu ID %2 placeholder %3",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["members", "user"],
          ["roles", "role"],
          ["members & roles", "mentionable"],
          ["channels", "channel"],
        ],
      },
      { type: "field_input", name: "ID", text: "entity_menu" },
      { type: "field_input", name: "PLACEHOLDER", text: "Pick from server…" },
    ],
    message1: "channels %1 min %2 max %3 disabled %4",
    args1: [
      {
        type: "field_dropdown",
        name: "CHANNEL_FILTER",
        options: [
          ["any", "any"],
          ["text only", "text"],
          ["voice only", "voice"],
          ["announcements", "announcement"],
          ["forums", "forum"],
          ["stage channels", "stage"],
          ["categories", "category"],
          ["media channels", "media"],
        ],
      },
      { type: "field_number", name: "MIN", value: 1, min: 1, max: 25, precision: 1 },
      { type: "field_number", name: "MAX", value: 1, min: 1, max: 25, precision: 1 },
      { type: "field_checkbox", name: "DISABLED", checked: false },
    ],
    previousStatement: "component",
    nextStatement: "component",
    colour: COMPONENT_COLOUR,
    tooltip:
      "Auto-populated Discord picker for members, roles, or channels. Handle choices with 'when select menu ID ... is chosen' and use {selected}.",
  },
  {
    type: "select_option",
    message0: "option %1 value %2",
    args0: [
      { type: "field_input", name: "LABEL", text: "Option 1" },
      { type: "field_input", name: "VALUE", text: "option_1" },
    ],
    message1: "description %1 emoji %2 default %3",
    args1: [
      { type: "field_input", name: "DESCRIPTION", text: "" },
      { type: "field_input", name: "EMOJI", text: "" },
      { type: "field_checkbox", name: "DEFAULT", checked: false },
    ],
    previousStatement: "select_option",
    nextStatement: "select_option",
    colour: COMPONENT_COLOUR,
    tooltip: `One choice in a select menu. Its value becomes {selected} when chosen. ${PLACEHOLDERS}`,
  },
  {
    type: "component_new_row",
    message0: "new row",
    previousStatement: "component",
    nextStatement: "component",
    colour: COMPONENT_COLOUR,
    tooltip: "Starts a new line of buttons below the previous ones (up to 5 rows per message).",
  },
  {
    type: "show_modal",
    message0: "open modal ID %1 title %2",
    args0: [
      { type: "field_input", name: "ID", text: "feedback_modal" },
      { type: "field_input", name: "TITLE", text: "Send feedback" },
    ],
    message1: "inputs %1",
    args1: [{ type: "input_statement", name: "INPUTS", check: "modal_input" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: COMPONENT_COLOUR,
    tooltip:
      "Opens a popup form (must be the first response on a command, button, or select menu). Handle submissions with 'when modal ID ... is submitted'.",
  },
  {
    type: "modal_text_input",
    message0: "input ID %1 label %2 style %3",
    args0: [
      { type: "field_input", name: "ID", text: "details" },
      { type: "field_input", name: "LABEL", text: "Details" },
      {
        type: "field_dropdown",
        name: "STYLE",
        options: [
          ["short line", "short"],
          ["paragraph", "paragraph"],
        ],
      },
    ],
    message1: "placeholder %1 default %2 required %3",
    args1: [
      { type: "field_input", name: "PLACEHOLDER", text: "" },
      { type: "field_multiline_text", name: "VALUE", text: "", maxLength: 4000 },
      { type: "field_checkbox", name: "REQUIRED", checked: true },
    ],
    previousStatement: "modal_input",
    nextStatement: "modal_input",
    colour: COMPONENT_COLOUR,
    tooltip: "A text field inside a modal (up to 5 per modal). Read it on submit with {modal.ID}.",
  },
  {
    type: "react",
    message0: "react with %1",
    args0: [{ type: "field_input", name: "EMOJI", text: "👍" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ACTION_COLOUR,
    tooltip: "A unicode emoji, or a custom one written name:id.",
  },
  {
    type: "add_role",
    message0: "give role %1",
    args0: [{ type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ROLE_COLOUR,
    tooltip: "Pick a role or enter {option.role} / {selected}. The bot's role must be above it.",
  },
  {
    type: "remove_role",
    message0: "remove role %1",
    args0: [{ type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ROLE_COLOUR,
    tooltip: "Pick a role or enter {option.role} / {selected}. The bot's role must be above it.",
  },
  {
    type: "set_member_role",
    message0: "%1 role %2 on member %3",
    args0: [
      {
        type: "field_dropdown",
        name: "ACTION",
        options: [
          ["give", "add"],
          ["remove", "remove"],
        ],
      },
      { type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" },
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ROLE_COLOUR,
    tooltip:
      "Adds or removes a role for any member ID ({user.id}, {option.member}, {target.id}). Supports {created.role.id}.",
  },
  {
    type: "create_role",
    message0: "create role %1 color %2 display separately %3 mentionable %4",
    args0: [
      { type: "field_input", name: "NAME", text: "New Role" },
      { type: "field_hex_color", name: "COLOR", text: "" },
      { type: "field_checkbox", name: "HOIST", checked: false },
      { type: "field_checkbox", name: "MENTIONABLE", checked: false },
    ],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ROLE_COLOUR,
    tooltip:
      "Creates a server role (optional #RRGGBB color). Use {created.role.id} or {created.role} in later blocks.",
  },
  {
    type: "delete_role",
    message0: "delete role %1",
    args0: [{ type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" }],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: ROLE_COLOUR,
    tooltip: "Deletes a server role (supports {created.role.id}).",
  },
  {
    type: "timeout_member",
    message0: "timeout member %1 for %2 minutes",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
      { type: "field_number", name: "MINUTES", value: 10, min: 1, max: 40320, precision: 1 },
    ],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip:
      "Prevents a member from communicating for up to 28 days. Use {user.id}, {target.id}, or {option.member}. The bot needs Moderate Members.",
  },
  {
    type: "kick_member",
    message0: "kick member %1",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip:
      "Removes a member from the server. Use {user.id}, {target.id}, or {option.member}. The bot needs Kick Members.",
  },
  {
    type: "ban_member",
    message0: "ban member %1",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip:
      "Bans a member from the server. Use {user.id}, {target.id}, or {option.member}. The bot needs Ban Members.",
  },
  {
    type: "unban_user",
    message0: "unban user %1",
    args0: [
      { type: "field_discord_resource", name: "USER_ID", text: "{user.id}", resource: "member" },
    ],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip: "Removes a ban for a user ID on the server. The bot needs Ban Members.",
  },
  {
    type: "remove_timeout",
    message0: "remove timeout from %1",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip: "Clears a member's communication timeout.",
  },
  {
    type: "set_nickname",
    message0: "set nickname of %1 to %2",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
      { type: "field_input", name: "NICKNAME", text: "" },
    ],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip: "Changes a member's nickname (leave blank to reset it).",
  },
  {
    type: "moderate_voice",
    message0: "voice %1 member %2 move to channel %3",
    args0: [
      {
        type: "field_dropdown",
        name: "ACTION",
        options: [
          ["mute", "mute"],
          ["unmute", "unmute"],
          ["deafen", "deafen"],
          ["undeafen", "undeafen"],
          ["disconnect", "disconnect"],
          ["move", "move"],
        ],
      },
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
    ],
    message1: "reason %1",
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip:
      "Server-mutes, deafens, disconnects, or moves a member in voice. Destination channel is required for move.",
  },
  {
    type: "create_automod_rule",
    message0: "create AutoMod rule %1 blocking keywords %2",
    args0: [
      { type: "field_input", name: "NAME", text: "Blocked words" },
      { type: "field_input", name: "KEYWORDS", text: "spam, scam" },
    ],
    message1: "block explanation %1 alert channel %2",
    args1: [
      { type: "field_input", name: "CUSTOM_MESSAGE", text: "" },
      { type: "field_discord_resource", name: "ALERT_CHANNEL_ID", text: "", resource: "channel" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip:
      "Creates a keyword-blocking AutoMod rule (comma-separated keywords) with optional alert channel.",
  },
  {
    type: "delete_triggering_message",
    message0: "delete triggering message",
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip:
      "Deletes the message that matched a message trigger. The bot needs Manage Messages in that channel.",
  },
  {
    type: "direct_message_member",
    message0: "direct message member %1",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    message1: "message %1",
    args1: [
      {
        type: "field_multiline_text",
        name: "CONTENT",
        text: "Please review the server rules.",
        maxLength: 2000,
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: MODERATION_COLOUR,
    tooltip: "Sends a private message. Use {user.id}, {target.id}, or {option.member}.",
  },
  {
    type: "logic_if",
    message0: "if %1",
    args0: [{ type: "input_value", name: "CONDITION" }],
    message1: "then %1",
    args1: [{ type: "input_statement", name: "THEN", check: "action" }],
    message2: "else %1",
    args2: [{ type: "input_statement", name: "ELSE", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: LOGIC_COLOUR,
    tooltip: "Runs the first branch when the condition holds, the second one otherwise.",
  },
  {
    type: "logic_if_only",
    message0: "if %1",
    args0: [{ type: "input_value", name: "CONDITION" }],
    message1: "then %1",
    args1: [{ type: "input_statement", name: "THEN", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: LOGIC_COLOUR,
    tooltip: "Compact conditional block that runs actions only when the condition is true.",
  },
  {
    type: "logic_if_elseif",
    message0: "if %1",
    args0: [{ type: "input_value", name: "COND1" }],
    message1: "then %1",
    args1: [{ type: "input_statement", name: "THEN1", check: "action" }],
    message2: "else if %1",
    args2: [{ type: "input_value", name: "COND2" }],
    message3: "then %1",
    args3: [{ type: "input_statement", name: "THEN2", check: "action" }],
    message4: "else %1",
    args4: [{ type: "input_statement", name: "ELSE", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: LOGIC_COLOUR,
    tooltip: "Checks two conditions in sequence with a fallback else branch.",
  },
  {
    type: "logic_ternary",
    message0: "if %1 then %2 else %3",
    args0: [
      { type: "input_value", name: "CONDITION" },
      { type: "input_value", name: "WHEN_TRUE" },
      { type: "input_value", name: "WHEN_FALSE" },
    ],
    inputsInline: true,
    output: null,
    colour: LOGIC_COLOUR,
    tooltip: "Inline condition returning one of two values depending on whether it is true.",
  },
  {
    type: "logic_is_empty",
    message0: "%1 is empty",
    args0: [{ type: "input_value", name: "VALUE" }],
    inputsInline: true,
    output: null,
    colour: LOGIC_COLOUR,
    tooltip: "Returns true when text has no visible characters.",
  },
  {
    type: "logic_var_exists",
    message0: "%1 %2 is set",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
    ],
    output: null,
    colour: LOGIC_COLOUR,
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Checks whether a local, member, or server variable has been assigned a value.",
  },
  {
    type: "logic_list_contains",
    message0: "list %1 split by %2 contains %3 (case-sensitive %4)",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
      { type: "input_value", name: "ITEM" },
      { type: "field_checkbox", name: "CASE_SENSITIVE", checked: false },
    ],
    inputsInline: true,
    output: null,
    colour: LOGIC_COLOUR,
    tooltip: "Checks whether a trimmed delimited list contains the given item.",
  },
  {
    type: "logic_compare",
    message0: "%1 %2 %3",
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
    output: null,
    colour: LOGIC_COLOUR,
    tooltip: "Numbers compare as numbers, everything else as text. Contains ignores case.",
  },
  {
    type: "logic_operation",
    message0: "%1 %2 %3",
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
    output: null,
    colour: LOGIC_COLOUR,
    tooltip: "And is true when both conditions are; or when at least one of them is.",
  },
  {
    type: "logic_not",
    message0: "not %1",
    args0: [{ type: "input_value", name: "VALUE" }],
    output: null,
    colour: LOGIC_COLOUR,
    tooltip: "True when the condition is false, and false when it is true.",
  },
  {
    type: "logic_boolean",
    message0: "%1",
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
    output: null,
    colour: LOGIC_COLOUR,
    tooltip: "A condition that is always true, or always false.",
  },
  {
    type: "has_role",
    message0: "member has role %1",
    args0: [{ type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" }],
    output: null,
    colour: LOGIC_COLOUR,
    tooltip: "Whether the member who triggered this has the role.",
  },
  {
    type: "has_permission",
    message0: "member has permission %1",
    args0: [
      {
        type: "field_dropdown",
        name: "PERMISSION",
        options: COMMAND_PERMISSION_OPTIONS.slice(1),
      },
    ],
    output: null,
    colour: LOGIC_COLOUR,
    tooltip:
      "True when the member running a command, button, menu, or modal holds this Discord permission (or Administrator).",
  },
  {
    type: "value_text",
    message0: "“ %1 ”",
    args0: [{ type: "field_input", name: "TEXT", text: "" }],
    output: null,
    colour: VALUE_COLOUR,
    tooltip: `Some text. ${PLACEHOLDERS}`,
  },
  {
    type: "value_number",
    message0: "%1",
    args0: [{ type: "field_number", name: "NUM", value: 0, precision: 1 }],
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "A whole number.",
  },
  {
    type: "value_option",
    message0: "option %1",
    args0: [{ type: "field_input", name: "NAME", text: "text" }],
    output: null,
    colour: VALUE_COLOUR,
    extensions: [NAME_EXTENSION],
    tooltip: "The value given to this slash command option, empty when it was left out.",
  },
  {
    type: "value_selected",
    message0: "selected value",
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "The option value(s) or ID(s) chosen in a select menu trigger.",
  },
  {
    type: "value_modal_field",
    message0: "modal field %1",
    args0: [{ type: "field_input", name: "ID", text: "details" }],
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "The text submitted in a modal input with this ID.",
  },
  {
    type: "value_target",
    message0: "target %1",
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
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Information about the right-clicked user or message in a context menu command.",
  },
  {
    type: "value_random",
    message0: "random from %1 to %2",
    args0: [
      { type: "input_value", name: "MIN" },
      { type: "input_value", name: "MAX" },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "A whole number between the two, both included.",
  },
  {
    type: "value_math",
    message0: "%1 %2 %3",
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
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Whole numbers only: division drops the remainder.",
  },
  {
    type: "value_text_op",
    message0: "%1 of %2",
    args0: [
      {
        type: "field_dropdown",
        name: "OP",
        options: [
          ["length", "length"],
          ["uppercase", "uppercase"],
          ["lowercase", "lowercase"],
          ["trim spaces", "trim"],
        ],
      },
      { type: "input_value", name: "VALUE" },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Measures text length (characters) or converts case / trims spaces.",
  },
  {
    type: "value_text_replace",
    message0: "in %1 replace %2 with %3",
    args0: [
      { type: "input_value", name: "TEXT" },
      { type: "input_value", name: "FROM" },
      { type: "input_value", name: "TO" },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Replaces every occurrence of a substring with another value.",
  },
  {
    type: "value_random_choice",
    message0: "random choice from %1",
    args0: [{ type: "field_input", name: "ITEMS", text: "Heads, Tails" }],
    output: null,
    colour: VALUE_COLOUR,
    tooltip: `Picks one random item from a comma-separated list (1 to 50 entries). ${PLACEHOLDERS}`,
  },
  {
    type: "value_discord_timestamp",
    message0: "Discord timestamp %1 sec from now (%2)",
    args0: [
      { type: "input_value", name: "OFFSET" },
      {
        type: "field_dropdown",
        name: "STYLE",
        options: [
          ["relative (in 5m)", "relative"],
          ["short time (16:20)", "short_time"],
          ["long time (16:20:30)", "long_time"],
          ["short date (20/04/2026)", "short_date"],
          ["long date (20 April 2026)", "long_date"],
          ["date & time", "short_date_time"],
          ["weekday, date & time", "long_date_time"],
        ],
      },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Builds a localized Discord <t:UNIX:style> tag offset in seconds from the event time.",
  },
  {
    type: "value_concat",
    message0: "join %1 + %2",
    args0: [
      { type: "input_value", name: "LEFT" },
      { type: "input_value", name: "RIGHT" },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Joins two values together as text (up to 2000 characters).",
  },
  {
    type: "value_coalesce",
    message0: "%1 if empty use %2",
    args0: [
      { type: "input_value", name: "VALUE" },
      { type: "input_value", name: "FALLBACK" },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Returns the first value when non-empty, or the fallback otherwise.",
  },
  {
    type: "value_list_length",
    message0: "length of list %1 split by %2",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Counts non-empty items in a delimited list.",
  },
  {
    type: "value_list_get",
    message0: "item #%1 from list %2 split by %3",
    args0: [
      { type: "input_value", name: "INDEX" },
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Gets the 1-based item from a delimited list (empty text if out of range).",
  },
  {
    type: "value_list_append",
    message0: "add %1 to list %2 split by %3 (unique %4)",
    args0: [
      { type: "input_value", name: "ITEM" },
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
      { type: "field_checkbox", name: "UNIQUE", checked: true },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Appends an item to a delimited list (skipping duplicates when unique is checked).",
  },
  {
    type: "value_list_remove",
    message0: "remove %1 from list %2 split by %3 (case-sensitive %4)",
    args0: [
      { type: "input_value", name: "ITEM" },
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
      { type: "field_checkbox", name: "CASE_SENSITIVE", checked: false },
    ],
    inputsInline: true,
    output: null,
    colour: VALUE_COLOUR,
    tooltip: "Removes matching items from a delimited list.",
  },
  {
    type: "variable_get",
    message0: "%1 %2",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
    ],
    output: null,
    colour: VARIABLE_COLOUR,
    extensions: [VARIABLE_EXTENSION],
    tooltip: "A variable's value. Member and server variables are saved between runs.",
  },
  {
    type: "variable_set",
    message0: "set %1 %2 to %3",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
      { type: "input_value", name: "VALUE" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: VARIABLE_COLOUR,
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Member and server variables are saved between runs.",
  },
  {
    type: "variable_change",
    message0: "change %1 %2 by %3",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "points" },
      { type: "input_value", name: "BY" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: VARIABLE_COLOUR,
    extensions: [VARIABLE_EXTENSION],
    tooltip: "Adds a number to the variable, which starts at 0.",
  },
  {
    type: "flow_wait",
    message0: "wait %1 seconds",
    args0: [{ type: "field_number", name: "SECONDS", value: 5, min: 1, max: 300, precision: 1 }],
    previousStatement: "action",
    nextStatement: "action",
    colour: FLOW_COLOUR,
    tooltip: "Up to 300 seconds, and 10 minutes for a whole run.",
  },
  {
    type: "flow_repeat",
    message0: "repeat %1 times (index local %2)",
    args0: [
      { type: "input_value", name: "COUNT" },
      { type: "field_input", name: "INDEX_VAR", text: "i" },
    ],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "DO", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: FLOW_COLOUR,
    tooltip:
      "Repeats actions up to 25 times, optionally saving the 1-based counter into a local variable.",
  },
  {
    type: "flow_for_each",
    message0: "for each local %1 in %2 split by %3",
    args0: [
      { type: "field_input", name: "ITEM_VAR", text: "item" },
      { type: "input_value", name: "LIST" },
      { type: "field_input", name: "SEPARATOR", text: "," },
    ],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "DO", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: FLOW_COLOUR,
    tooltip: "Iterates over up to 25 trimmed non-empty items in a separated text list.",
  },
  {
    type: "flow_break",
    message0: "break loop",
    previousStatement: "action",
    colour: FLOW_COLOUR,
    tooltip: "Exits the current repeat or for-each loop early.",
  },
  {
    type: "flow_continue",
    message0: "next loop iteration",
    previousStatement: "action",
    colour: FLOW_COLOUR,
    tooltip: "Skips the rest of the current loop pass and moves to the next iteration.",
  },
  {
    type: "flow_cooldown",
    message0: "cooldown %1 %2 for %3 s",
    args0: [
      { type: "field_dropdown", name: "SCOPE", options: SCOPES },
      { type: "field_input", name: "NAME", text: "daily" },
      { type: "input_value", name: "SECONDS" },
    ],
    message1: "if active do %1",
    args1: [{ type: "input_statement", name: "ON_COOLDOWN", check: "action" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: FLOW_COLOUR,
    extensions: [VARIABLE_EXTENSION],
    tooltip:
      "Rate-limits runs using {scope} cooldown state (persists for member/server). Use {cooldown.remaining} and {cooldown.until} inside the active branch.",
  },
  {
    type: "flow_http_request",
    message0: "HTTP %1 %2",
    args0: [
      { type: "field_dropdown", name: "METHOD", options: HTTP_METHODS },
      { type: "field_input", name: "URL", text: "https://api.example.com/data" },
    ],
    message1: "headers %1",
    args1: [
      {
        type: "field_multiline_text",
        name: "HEADERS",
        text: "",
        maxLength: 2000,
      },
    ],
    message2: "body %1",
    args2: [
      {
        type: "field_multiline_text",
        name: "BODY",
        text: "",
        maxLength: 4000,
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    colour: FLOW_COLOUR,
    tooltip:
      "Calls an external HTTPS API (max 3 per run, 5s timeout). Read responses afterwards with {http.status}, {http.ok}, {http.body}, and {http.json.PATH}.",
  },
  {
    type: "flow_stop",
    message0: "stop",
    previousStatement: "action",
    colour: FLOW_COLOUR,
    tooltip: "Ends this trigger's run here.",
  },
  {
    type: "subflow_def",
    message0: "subflow %1",
    args0: [{ type: "field_input", name: "NAME", text: "helper" }],
    message1: "do %1",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    colour: FLOW_COLOUR,
    extensions: [NAME_EXTENSION],
    tooltip:
      "Define a reusable sequence of actions you can call from any trigger with 'run subflow'.",
  },
  {
    type: "subflow_call",
    message0: "run subflow %1",
    args0: [{ type: "field_input", name: "NAME", text: "helper" }],
    previousStatement: "action",
    nextStatement: "action",
    colour: FLOW_COLOUR,
    extensions: [NAME_EXTENSION],
    tooltip: "Run a named subflow defined elsewhere in the workspace.",
  },
];

export const blockDefinitions = definitions;

let registered = false;

/** Zoom the canvas opens at, and the fixed zoom of the toolbox flyout. */
export const CANVAS_START_SCALE = 0.85;

/** Toolbox rows show their category colour as a small swatch instead of Blockly's side bar. */
class DisblockToolboxCategory extends Blockly.ToolboxCategory {
  protected override addColourBorder_(colour: string): void {
    this.rowDiv_?.style.setProperty("--category-colour", colour);
  }
}

/**
 * The toolbox flyout keeps one size: Blockly otherwise scales it with the canvas zoom, so
 * zooming in on the workspace blew the block palette up as well.
 */
class DisblockToolboxFlyout extends Blockly.VerticalFlyout {
  override getFlyoutScale(): number {
    return CANVAS_START_SCALE;
  }
}

/** Define Disblock's blocks once per page load. */
export function registerBlocks(): void {
  if (registered) {
    return;
  }
  Blockly.registry.register(
    Blockly.registry.Type.TOOLBOX_ITEM,
    Blockly.ToolboxCategory.registrationName,
    DisblockToolboxCategory,
    true,
  );
  Blockly.registry.register(
    Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX,
    Blockly.registry.DEFAULT,
    DisblockToolboxFlyout,
    true,
  );
  registerDiscordPickerField();
  registerColorField();
  registerMultilineField();
  if (!Blockly.Extensions.isRegistered(NAME_EXTENSION)) {
    Blockly.Extensions.register(NAME_EXTENSION, function (this: Blockly.Block) {
      this.getField("NAME")?.setValidator((value: string) => sanitizeName(value) || null);
    });
  }
  if (!Blockly.Extensions.isRegistered(SUBCOMMAND_EXTENSION)) {
    Blockly.Extensions.register(SUBCOMMAND_EXTENSION, function (this: Blockly.Block) {
      this.getField("COMMAND")?.setValidator((value: string) => sanitizeName(value) || null);
      this.getField("SUBCOMMAND")?.setValidator((value: string) => sanitizeName(value) || null);
      this.getField("GROUP")?.setValidator((value: string) =>
        value.trim() ? sanitizeName(value) || null : "",
      );
    });
  }
  if (!Blockly.Extensions.isRegistered(VARIABLE_EXTENSION)) {
    Blockly.Extensions.register(VARIABLE_EXTENSION, function (this: Blockly.Block) {
      this.getField("NAME")?.setValidator((value: string) => sanitizeVariable(value) || null);
    });
  }
  Blockly.common.defineBlocksWithJsonArray(definitions);
  registered = true;
}

export const toolbox: Blockly.utils.toolbox.ToolboxDefinition = {
  kind: "categoryToolbox",
  contents: [
    {
      kind: "category",
      name: "Interactions",
      colour: TRIGGER_COLOUR,
      contents: [
        { kind: "block", type: "slash_command" },
        { kind: "block", type: "slash_subcommand" },
        { kind: "block", type: "user_command" },
        { kind: "block", type: "message_command" },
        { kind: "block", type: "button_click" },
        { kind: "block", type: "select_menu_trigger" },
        { kind: "block", type: "modal_submit" },
      ],
    },
    {
      kind: "category",
      name: "Gateway Events",
      colour: TRIGGER_COLOUR,
      contents: [
        { kind: "block", type: "member_join" },
        { kind: "block", type: "member_leave" },
        { kind: "block", type: "member_update" },
        { kind: "block", type: "member_ban" },
        { kind: "block", type: "member_unban" },
        { kind: "block", type: "message_contains" },
        { kind: "block", type: "message_edit" },
        { kind: "block", type: "message_delete" },
        { kind: "block", type: "reaction_add" },
        { kind: "block", type: "reaction_remove" },
        { kind: "block", type: "thread_create" },
        { kind: "block", type: "channel_create" },
        { kind: "block", type: "channel_delete" },
        { kind: "block", type: "role_create" },
        { kind: "block", type: "role_delete" },
        { kind: "block", type: "invite_create" },
        { kind: "block", type: "invite_delete" },
        { kind: "block", type: "guild_scheduled_event" },
        { kind: "block", type: "audit_log_entry_create" },
        { kind: "block", type: "stage_instance_event" },
        { kind: "block", type: "webhooks_update" },
        { kind: "block", type: "guild_expressions_update" },
        { kind: "block", type: "automod_execution" },
        { kind: "block", type: "poll_vote_add" },
        { kind: "block", type: "poll_vote_remove" },
        { kind: "block", type: "voice_state_update" },
        { kind: "block", type: "schedule" },
      ],
    },
    {
      kind: "category",
      name: "Interactions · Options",
      colour: OPTION_COLOUR,
      contents: [
        { kind: "block", type: "command_option" },
        { kind: "block", type: "command_option_choice" },
      ],
    },
    {
      kind: "category",
      name: "Logic & State",
      colour: LOGIC_COLOUR,
      contents: [
        { kind: "block", type: "logic_if_only" },
        { kind: "block", type: "logic_if" },
        { kind: "block", type: "logic_if_elseif" },
        {
          kind: "block",
          type: "logic_compare",
          inputs: {
            LEFT: { block: { type: "variable_get", fields: { SCOPE: "member", NAME: "points" } } },
            RIGHT: { block: { type: "value_number", fields: { NUM: 10 } } },
          },
        },
        { kind: "block", type: "logic_operation" },
        { kind: "block", type: "logic_not" },
        {
          kind: "block",
          type: "logic_ternary",
          inputs: {
            CONDITION: { block: { type: "logic_boolean", fields: { VALUE: "true" } } },
            WHEN_TRUE: { block: { type: "value_text", fields: { TEXT: "yes" } } },
            WHEN_FALSE: { block: { type: "value_text", fields: { TEXT: "no" } } },
          },
        },
        {
          kind: "block",
          type: "logic_is_empty",
          inputs: {
            VALUE: { block: { type: "value_text", fields: { TEXT: "{args}" } } },
          },
        },
        { kind: "block", type: "logic_var_exists" },
        {
          kind: "block",
          type: "logic_list_contains",
          inputs: {
            LIST: { block: { type: "value_text", fields: { TEXT: "alpha, beta, gamma" } } },
            ITEM: { block: { type: "value_text", fields: { TEXT: "beta" } } },
          },
        },
        { kind: "block", type: "has_role" },
        { kind: "block", type: "has_permission" },
        { kind: "block", type: "logic_boolean" },
      ],
    },
    {
      kind: "category",
      name: "Values",
      colour: VALUE_COLOUR,
      contents: [
        { kind: "block", type: "value_text" },
        { kind: "block", type: "value_number" },
        { kind: "block", type: "value_option" },
        { kind: "block", type: "value_selected" },
        { kind: "block", type: "value_modal_field" },
        { kind: "block", type: "value_target" },
        {
          kind: "block",
          type: "value_random",
          inputs: {
            MIN: { block: { type: "value_number", fields: { NUM: 1 } } },
            MAX: { block: { type: "value_number", fields: { NUM: 6 } } },
          },
        },
        { kind: "block", type: "value_math" },
        {
          kind: "block",
          type: "value_text_op",
          inputs: { VALUE: { block: { type: "value_text", fields: { TEXT: "{user.name}" } } } },
        },
        {
          kind: "block",
          type: "value_text_replace",
          inputs: {
            TEXT: { block: { type: "value_text", fields: { TEXT: "Hello {user.name}" } } },
            FROM: { block: { type: "value_text", fields: { TEXT: "Hello" } } },
            TO: { block: { type: "value_text", fields: { TEXT: "Welcome" } } },
          },
        },
        { kind: "block", type: "value_random_choice" },
        {
          kind: "block",
          type: "value_concat",
          inputs: {
            LEFT: { block: { type: "value_text", fields: { TEXT: "Hello, " } } },
            RIGHT: { block: { type: "value_text", fields: { TEXT: "{user.mention}" } } },
          },
        },
        {
          kind: "block",
          type: "value_coalesce",
          inputs: {
            VALUE: { block: { type: "value_text", fields: { TEXT: "{args}" } } },
            FALLBACK: { block: { type: "value_text", fields: { TEXT: "default" } } },
          },
        },
        {
          kind: "block",
          type: "value_discord_timestamp",
          inputs: { OFFSET: { block: { type: "value_number", fields: { NUM: 300 } } } },
        },
        {
          kind: "block",
          type: "value_list_length",
          inputs: { LIST: { block: { type: "value_text", fields: { TEXT: "a, b, c" } } } },
        },
        {
          kind: "block",
          type: "value_list_get",
          inputs: {
            INDEX: { block: { type: "value_number", fields: { NUM: 1 } } },
            LIST: { block: { type: "value_text", fields: { TEXT: "a, b, c" } } },
          },
        },
        {
          kind: "block",
          type: "value_list_append",
          inputs: {
            ITEM: { block: { type: "value_text", fields: { TEXT: "new" } } },
            LIST: { block: { type: "value_text", fields: { TEXT: "a, b" } } },
          },
        },
        {
          kind: "block",
          type: "value_list_remove",
          inputs: {
            ITEM: { block: { type: "value_text", fields: { TEXT: "a" } } },
            LIST: { block: { type: "value_text", fields: { TEXT: "a, b" } } },
          },
        },
      ],
    },
    {
      kind: "category",
      name: "Variables",
      colour: VARIABLE_COLOUR,
      contents: [
        {
          kind: "block",
          type: "variable_change",
          fields: { SCOPE: "member" },
          inputs: { BY: { block: { type: "value_number", fields: { NUM: 1 } } } },
        },
        {
          kind: "block",
          type: "variable_set",
          fields: { SCOPE: "member" },
          inputs: { VALUE: { block: { type: "value_number", fields: { NUM: 0 } } } },
        },
        { kind: "block", type: "variable_get", fields: { SCOPE: "member" } },
      ],
    },
    {
      kind: "category",
      name: "API Messages",
      colour: ACTION_COLOUR,
      contents: [
        { kind: "block", type: "reply" },
        { kind: "block", type: "reply_rich" },
        { kind: "block", type: "send_message" },
        { kind: "block", type: "send_rich_message" },
        { kind: "block", type: "update_message" },
        {
          kind: "block",
          type: "message_poll",
          inputs: {
            ANSWERS: {
              block: {
                type: "poll_answer",
                fields: { TEXT: "Yes", EMOJI: "👍" },
                next: {
                  block: {
                    type: "poll_answer",
                    fields: { TEXT: "No", EMOJI: "👎" },
                  },
                },
              },
            },
          },
        },
        { kind: "block", type: "poll_answer" },
        { kind: "block", type: "message_attachment" },
        { kind: "block", type: "react" },
        { kind: "block", type: "clear_reactions" },
        { kind: "block", type: "edit_message" },
        { kind: "block", type: "delete_message_by_id" },
        { kind: "block", type: "end_poll" },
        { kind: "block", type: "pin_message" },
        { kind: "block", type: "unpin_message" },
        { kind: "block", type: "publish_message" },
        { kind: "block", type: "execute_webhook" },
        { kind: "block", type: "trigger_typing" },
      ],
    },
    {
      kind: "category",
      name: "Embeds",
      colour: EMBED_COLOUR,
      contents: [
        { kind: "block", type: "embed" },
        { kind: "block", type: "embed_field" },
        { kind: "block", type: "embed_author" },
        { kind: "block", type: "embed_footer" },
        { kind: "block", type: "embed_image" },
        { kind: "block", type: "embed_thumbnail" },
        { kind: "block", type: "embed_url" },
      ],
    },
    {
      kind: "category",
      name: "Interactions · Components",
      colour: COMPONENT_COLOUR,
      contents: [
        { kind: "block", type: "component_button" },
        { kind: "block", type: "component_link_button" },
        {
          kind: "block",
          type: "component_select_menu",
          inputs: {
            OPTIONS: {
              block: {
                type: "select_option",
                fields: { LABEL: "Option 1", VALUE: "option_1" },
                next: {
                  block: {
                    type: "select_option",
                    fields: { LABEL: "Option 2", VALUE: "option_2" },
                  },
                },
              },
            },
          },
        },
        { kind: "block", type: "component_entity_select_menu" },
        { kind: "block", type: "select_option" },
        { kind: "block", type: "component_new_row" },
        {
          kind: "block",
          type: "show_modal",
          inputs: {
            INPUTS: {
              block: {
                type: "modal_text_input",
                fields: { ID: "details", LABEL: "Details", STYLE: "paragraph", REQUIRED: true },
              },
            },
          },
        },
        { kind: "block", type: "modal_text_input" },
      ],
    },
    {
      kind: "category",
      name: "API Channels & Threads",
      colour: THREAD_COLOUR,
      contents: [
        { kind: "block", type: "create_thread_from_message" },
        { kind: "block", type: "create_thread" },
        { kind: "block", type: "create_forum_post" },
        { kind: "block", type: "join_thread" },
        { kind: "block", type: "create_channel" },
        { kind: "block", type: "update_channel" },
        { kind: "block", type: "delete_channel" },
        { kind: "block", type: "set_channel_permission" },
        { kind: "block", type: "update_thread" },
        { kind: "block", type: "add_thread_member" },
        { kind: "block", type: "remove_thread_member" },
      ],
    },
    {
      kind: "category",
      name: "API Webhooks & Events",
      colour: THREAD_COLOUR,
      contents: [
        { kind: "block", type: "create_invite" },
        { kind: "block", type: "delete_invite" },
        { kind: "block", type: "create_scheduled_event" },
        { kind: "block", type: "delete_scheduled_event" },
        { kind: "block", type: "create_webhook" },
        { kind: "block", type: "delete_webhook" },
        { kind: "block", type: "create_stage_instance" },
        { kind: "block", type: "update_stage_instance" },
        { kind: "block", type: "delete_stage_instance" },
      ],
    },
    {
      kind: "category",
      name: "API Guild & Members",
      colour: ROLE_COLOUR,
      contents: [
        { kind: "block", type: "add_role" },
        { kind: "block", type: "remove_role" },
        { kind: "block", type: "set_member_role" },
        { kind: "block", type: "create_role" },
        { kind: "block", type: "delete_role" },
      ],
    },
    {
      kind: "category",
      name: "API Moderation",
      colour: MODERATION_COLOUR,
      contents: [
        { kind: "block", type: "timeout_member" },
        { kind: "block", type: "remove_timeout" },
        { kind: "block", type: "set_nickname" },
        { kind: "block", type: "moderate_voice" },
        { kind: "block", type: "kick_member" },
        { kind: "block", type: "ban_member" },
        { kind: "block", type: "unban_user" },
        { kind: "block", type: "create_automod_rule" },
        { kind: "block", type: "delete_triggering_message" },
        { kind: "block", type: "bulk_delete_messages" },
        { kind: "block", type: "direct_message_member" },
      ],
    },
    {
      kind: "category",
      name: "Flow",
      colour: FLOW_COLOUR,
      contents: [
        {
          kind: "block",
          type: "flow_repeat",
          inputs: { COUNT: { block: { type: "value_number", fields: { NUM: 3 } } } },
        },
        {
          kind: "block",
          type: "flow_for_each",
          inputs: { LIST: { block: { type: "value_text", fields: { TEXT: "one, two, three" } } } },
        },
        { kind: "block", type: "flow_break" },
        { kind: "block", type: "flow_continue" },
        {
          kind: "block",
          type: "flow_cooldown",
          inputs: { SECONDS: { block: { type: "value_number", fields: { NUM: 60 } } } },
        },
        { kind: "block", type: "flow_http_request" },
        { kind: "block", type: "flow_wait" },
        { kind: "block", type: "flow_stop" },
        { kind: "block", type: "subflow_def" },
        { kind: "block", type: "subflow_call" },
      ],
    },
  ],
};

/** Canvas colours per app theme, from the design system's surface, line and ink tokens. */
export const CANVAS_COLOURS = {
  night: {
    workspace: "#0f100e",
    toolbox: "#151713",
    toolboxInk: "#eef0e8",
    flyout: "#1c1e1a",
    flyoutInk: "#a5aa9c",
    scrollbar: "#41463c",
    insertion: "#eef0e8",
    cursor: "#c6f135",
    grid: "#252822",
  },
  day: {
    workspace: "#f3f4ee",
    toolbox: "#f9faf6",
    toolboxInk: "#151713",
    flyout: "#ffffff",
    flyoutInk: "#585e52",
    scrollbar: "#c3c8b8",
    insertion: "#151713",
    cursor: "#4a6500",
    grid: "#dfe2d7",
  },
} as const;

/** The Blockly theme for the app's Night or Day theme. */
export function createBlocklyTheme(theme: keyof typeof CANVAS_COLOURS): Blockly.Theme {
  const colours = CANVAS_COLOURS[theme];
  return Blockly.Theme.defineTheme(`disblock_${theme}`, {
    name: `disblock_${theme}`,
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: colours.workspace,
      toolboxBackgroundColour: colours.toolbox,
      toolboxForegroundColour: colours.toolboxInk,
      flyoutBackgroundColour: colours.flyout,
      flyoutForegroundColour: colours.flyoutInk,
      flyoutOpacity: 1,
      scrollbarColour: colours.scrollbar,
      scrollbarOpacity: 0.7,
      insertionMarkerColour: colours.insertion,
      insertionMarkerOpacity: 0.25,
      cursorColour: colours.cursor,
      selectedGlowColour: colours.cursor,
    },
    fontStyle: {
      family: '"Instrument Sans Variable", system-ui, sans-serif',
      weight: "600",
      size: 12,
    },
  });
}

/** Shown in a bot's editor until its owner saves something. */
export const starterWorkspace = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "slash_command",
        x: 40,
        y: 40,
        fields: {
          NAME: "ping",
          DESCRIPTION: "Check that the bot is alive",
          PERMISSION: "EVERYONE",
        },
        inputs: {
          ACTIONS: {
            block: { type: "reply", fields: { CONTENT: "Pong! 🏓", EPHEMERAL: false } },
          },
        },
      },
    ],
  },
};
