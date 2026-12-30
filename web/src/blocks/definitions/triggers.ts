import {
  NAME_EXTENSION,
  CALENDAR_EXTENSION,
  OPTION_KIND_EXTENSION,
  SUBCOMMAND_EXTENSION,
  COMMAND_PERMISSION_OPTIONS,
  COMMAND_CONTEXT_OPTIONS,
  COMMAND_INSTALLATION_OPTIONS,
  TRANSLATIONS_MUTATOR,
  TRANSLATIONS_SUMMARY_EXTENSION,
} from "./shared.ts";
import { WEEKDAYS, weekdayField } from "../calendar.ts";

/** Events, commands and their options. */
export const triggerBlocks = [
  {
    type: "slash_command",
    args0: [{ type: "field_input", name: "NAME", text: "hello" }],
    args1: [{ type: "field_input", name: "DESCRIPTION", text: "Say hello" }],
    args2: [{ type: "field_dropdown", name: "PERMISSION", options: COMMAND_PERMISSION_OPTIONS }],
    args3: [
      { type: "field_dropdown", name: "CONTEXTS", options: COMMAND_CONTEXT_OPTIONS },
      { type: "field_dropdown", name: "INSTALLATION", options: COMMAND_INSTALLATION_OPTIONS },
      { type: "field_checkbox", name: "NSFW", checked: false },
    ],
    args4: [{ type: "field_translations", name: "TRANSLATIONS" }],
    args5: [{ type: "input_statement", name: "OPTIONS", check: "option" }],
    args6: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    extensions: [NAME_EXTENSION, TRANSLATIONS_SUMMARY_EXTENSION],
    mutator: TRANSLATIONS_MUTATOR,
    tooltip:
      "A slash command members can type in your server. Restrict “who can run it” to hide it from non-staff by default.",
  },
  {
    type: "slash_subcommand",
    args0: [
      { type: "field_input", name: "COMMAND", text: "admin" },
      { type: "field_input", name: "GROUP", text: "" },
      { type: "field_input", name: "SUBCOMMAND", text: "warn" },
    ],
    args1: [{ type: "field_input", name: "DESCRIPTION", text: "Run a subcommand" }],
    args2: [
      { type: "field_dropdown", name: "CONTEXTS", options: COMMAND_CONTEXT_OPTIONS },
      { type: "field_dropdown", name: "INSTALLATION", options: COMMAND_INSTALLATION_OPTIONS },
      { type: "field_checkbox", name: "NSFW", checked: false },
    ],
    args3: [{ type: "field_translations", name: "TRANSLATIONS" }],
    args4: [{ type: "input_statement", name: "OPTIONS", check: "option" }],
    args5: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    extensions: [SUBCOMMAND_EXTENSION, TRANSLATIONS_SUMMARY_EXTENSION],
    mutator: TRANSLATIONS_MUTATOR,
    tooltip:
      "A slash subcommand (leave group blank for /command subcommand, or set group for /command group subcommand).",
  },
  {
    type: "autocomplete",
    args0: [{ type: "field_input", name: "OPTION", text: "item" }],
    args1: [
      { type: "field_input", name: "COMMAND", text: "buy" },
      { type: "field_input", name: "GROUP", text: "" },
      { type: "field_input", name: "SUBCOMMAND", text: "" },
    ],
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs each time someone types in this option of a slash command, to suggest choices with “suggest the choices”. Read the typed text and the other options with “option”, and saved lists with “variable”. It can use logic, values and this run's own variables, but no action and no change to a saved variable. It does not count as an execution.",
  },
  {
    type: "user_command",
    args0: [{ type: "field_input", name: "NAME", text: "Inspect User" }],
    args1: [{ type: "field_dropdown", name: "PERMISSION", options: COMMAND_PERMISSION_OPTIONS }],
    args2: [
      { type: "field_dropdown", name: "CONTEXTS", options: COMMAND_CONTEXT_OPTIONS },
      { type: "field_dropdown", name: "INSTALLATION", options: COMMAND_INSTALLATION_OPTIONS },
      { type: "field_checkbox", name: "NSFW", checked: false },
    ],
    args3: [{ type: "field_translations", name: "TRANSLATIONS" }],
    args4: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    extensions: [TRANSLATIONS_SUMMARY_EXTENSION],
    mutator: TRANSLATIONS_MUTATOR,
    tooltip:
      "Appears when right-clicking a user → Apps. Use {target}, {target.id}, or {target.name}.",
  },
  {
    type: "message_command",
    args0: [{ type: "field_input", name: "NAME", text: "Bookmark Message" }],
    args1: [{ type: "field_dropdown", name: "PERMISSION", options: COMMAND_PERMISSION_OPTIONS }],
    args2: [
      { type: "field_dropdown", name: "CONTEXTS", options: COMMAND_CONTEXT_OPTIONS },
      { type: "field_dropdown", name: "INSTALLATION", options: COMMAND_INSTALLATION_OPTIONS },
      { type: "field_checkbox", name: "NSFW", checked: false },
    ],
    args3: [{ type: "field_translations", name: "TRANSLATIONS" }],
    args4: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    extensions: [TRANSLATIONS_SUMMARY_EXTENSION],
    mutator: TRANSLATIONS_MUTATOR,
    tooltip:
      "Appears when right-clicking a message → Apps. Use {target.id}, {target.content}, {target.author}, or {target.author.id}.",
  },
  {
    type: "modal_submit",
    args0: [{ type: "field_input", name: "ID", text: "feedback_modal" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when someone submits a modal opened with “open form”. Read inputs with {modal.ID}.",
  },
  {
    type: "member_join",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when someone joins a server. Needs the Server Members intent.",
  },
  {
    type: "member_leave",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when someone leaves a server. Needs the Server Members intent.",
  },
  {
    type: "member_update",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a member's roles or nickname change. Needs the Server Members intent.",
  },
  {
    type: "member_ban",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a user is banned from a server. Use {user} and {user.id}.",
  },
  {
    type: "member_unban",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a user is unbanned from a server. Use {user} and {user.id}.",
  },
  {
    type: "message_contains",
    args0: [{ type: "field_input", name: "PATTERN", text: "ping" }],
    args1: [{ type: "field_checkbox", name: "CASE_SENSITIVE", checked: false }],
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a message contains this text. Needs the Message Content intent.",
  },
  {
    type: "message_create",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs for every non-bot message in a server channel. Needs the Message Content intent. Use {message.content}, {message.id}, {user}, and {channel}.",
  },
  {
    type: "message_edit",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when a message is edited. Needs the Message Content intent. Use {message.content} and {channel}.",
  },
  {
    type: "message_delete",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a message is deleted in a channel. Use {message.id} and {channel}.",
  },
  {
    type: "reaction_add",
    args0: [{ type: "field_input", name: "EMOJI", text: "" }],
    args1: [{ type: "field_input", name: "MESSAGE_ID", text: "" }],
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when someone reacts to a message. Leave emoji or message ID blank to match any. Use {emoji} and {message.id}.",
  },
  {
    type: "reaction_remove",
    args0: [{ type: "field_input", name: "EMOJI", text: "" }],
    args1: [{ type: "field_input", name: "MESSAGE_ID", text: "" }],
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when someone removes a reaction. Leave emoji or message ID blank to match any. Use {emoji} and {message.id}.",
  },
  {
    type: "thread_create",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a new thread or forum post is created. Use {thread.name} and {channel}.",
  },
  {
    type: "channel_create",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when a server channel is created. Use {channel}, {channel.id}, and {channel.name}.",
  },
  {
    type: "channel_update",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when a server channel changes. Use {channel}, {channel.id}, {channel.name}, {channel.topic}, and {channel.parent_id}.",
  },
  {
    type: "channel_delete",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a server channel is deleted. Use {channel.name} and {channel.id}.",
  },
  {
    type: "role_create",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a server role is created. Use {role}, {role.id}, and {role.name}.",
  },
  {
    type: "role_update",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a server role changes. Use {role}, {role.id}, and {role.name}.",
  },
  {
    type: "role_delete",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a server role is deleted. Use {role.id}.",
  },
  {
    type: "invite_create",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when an invite link is created. Use {invite.code}, {user}, and {channel}.",
  },
  {
    type: "invite_delete",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when an invite link expires or is revoked. Use {invite.code} and {channel}.",
  },
  {
    type: "guild_scheduled_event",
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
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs for Discord server scheduled-event changes. Use {event.id}, {event.name}, and {event.description}; subscriber events also provide {user}.",
  },
  {
    type: "audit_log_entry_create",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when Discord writes a server audit log entry (requires View Audit Log permission). Use {audit.action}, {audit.target_id}, {audit.reason}, and {user}.",
  },
  {
    type: "stage_instance_event",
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
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when a Stage live session starts, changes topic, or ends. Use {stage.topic}, {channel}, and {channel.id}.",
  },
  {
    type: "webhooks_update",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when webhooks in a channel are created, edited, or deleted. Use {channel} and {channel.id}.",
  },
  {
    type: "guild_expressions_update",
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
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when custom emojis or stickers are modified. Use {expression.count}.",
  },
  {
    type: "automod_execution",
    args0: [{ type: "field_input", name: "RULE_ID", text: "" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when Discord AutoMod blocks or flags content. Leave rule ID blank for any rule. Use {automod.keyword}, {automod.rule_id}, {user}.",
  },
  {
    type: "poll_vote_add",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a member votes on a poll. Use {user}, {poll.answer_id}, {message.id}.",
  },
  {
    type: "poll_vote_remove",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when a member removes a poll vote. Use {user}, {poll.answer_id}, {message.id}.",
  },
  {
    type: "voice_state_update",
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs at any change of a member in voice: they join, leave or switch channel, but also mute themselves or turn their camera on. Use {user} and {channel}.",
  },
  {
    type: "voice_join",
    args0: [{ type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when a member connects to voice. With a channel, runs when they enter it, even from another channel. Muting does not run it. Use {user} and {channel}.",
  },
  {
    type: "voice_leave",
    args0: [{ type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when a member disconnects from voice. With a channel, runs when they leave it, even for another channel. {channel} is the channel they left.",
  },
  {
    type: "voice_move",
    args0: [{ type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when a member goes from one voice channel to another: the one you choose, or any. Use {user}, {voice.previous_channel} and {channel}.",
  },
  {
    type: "button_click",
    args0: [{ type: "field_input", name: "ID", text: "verify" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip: "Runs when someone clicks a button with this ID.",
  },
  {
    type: "select_menu_trigger",
    args0: [{ type: "field_input", name: "ID", text: "menu" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs when someone picks an option or member/role/channel from a select menu with this ID. Use {selected} or the selected value block.",
  },
  {
    type: "schedule",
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
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs automatically at a fixed interval while the bot is online (1 minute to 30 days). Restarting the bot does not start the interval over.",
  },
  {
    type: "at_time",
    args0: [
      { type: "field_number", name: "TIMESTAMP", value: 1_800_000_000, min: 1, precision: 1 },
    ],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs once at this UTC Unix timestamp while the bot runtime is online. Past timestamps are not replayed.",
  },
  {
    type: "calendar",
    args0: [
      {
        type: "field_dropdown",
        name: "REPEAT",
        options: [
          ["every day", "daily"],
          ["every week", "weekly"],
          ["every month", "monthly"],
        ],
      },
      { type: "field_number", name: "HOUR", value: 9, min: 0, max: 23, precision: 1 },
      { type: "field_number", name: "MINUTE", value: 0, min: 0, max: 59, precision: 1 },
    ],
    args1: WEEKDAYS.map((day) => ({
      type: "field_checkbox",
      name: weekdayField(day),
      checked: day === "monday",
    })),
    args2: [{ type: "field_number", name: "DAY", value: 1, min: 1, max: 31, precision: 1 }],
    args3: [{ type: "field_input", name: "TIMEZONE", text: "Europe/Paris" }],
    args4: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    extensions: [CALENDAR_EXTENSION],
    tooltip:
      "Runs at this local time every day, on the days of the week you tick, or on one day of the month (the last day of shorter months). The time zone, such as Europe/Paris or UTC, follows daylight-saving changes. If the bot was offline at that time, it runs when it comes back within the hour.",
  },
  {
    type: "rss_item",
    args0: [
      { type: "field_input", name: "URL", text: "https://disblock.org/blog/changelog/rss.xml" },
    ],
    args1: [{ type: "field_checkbox", name: "WEBSUB", checked: true }],
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Subscribe to public RSS or Atom. After the first read, each new item starts a run. Check every minute and use WebSub when the feed advertises a hub.",
  },
  {
    type: "custom_event",
    args0: [{ type: "field_input", name: "NAME", text: "member_verified" }],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    extensions: [NAME_EXTENSION],
    tooltip:
      "Runs synchronously when another handler emits this custom event. Read the supplied value with “data received with the custom event”.",
  },
  {
    type: "on_error",
    args0: [],
    args1: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    tooltip:
      "Runs once after another trigger's actions fail, for example when Discord refuses a ban. Read what happened with {error.message} and {error.trigger}; {user}, {channel} and the other variables are those of the run that failed. A reply replaces “Something went wrong”, and is skipped when there is nobody to answer. It counts as an execution, and its own failure does not run it again.",
  },
  {
    type: "webhook_received",
    args0: [{ type: "field_input", name: "NAME", text: "orders" }],
    args1: [
      {
        type: "field_dropdown",
        name: "SIGNATURE_ALGORITHM",
        options: [
          ["no signature", "none"],
          ["HMAC-SHA256 hex", "hmac_sha256_hex"],
          ["HMAC-SHA256 Base64", "hmac_sha256_base64"],
          ["HMAC-SHA256 + timestamp", "hmac_sha256_timestamp"],
        ],
      },
      { type: "field_input", name: "SIGNATURE_HEADER", text: "x-webhook-signature" },
      { type: "field_input", name: "TIMESTAMP_HEADER", text: "" },
    ],
    args2: [{ type: "input_statement", name: "ACTIONS", check: "action" }],
    extensions: [NAME_EXTENSION],
    tooltip:
      "Runs when an HTTP POST arrives at the webhook URL shown in Bot Settings, where signing secrets are configured. Read payload and headers with {webhook.body}, {webhook.json.PATH}, {webhook.header.NAME}, {webhook.query.NAME}, or the “HTTP & webhooks” blocks.",
  },
  {
    type: "command_option",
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
    args1: [{ type: "field_input", name: "DESCRIPTION", text: "Some text" }],
    args2: [{ type: "field_input", name: "AUTOCOMPLETE", text: "" }],
    args3: [{ type: "input_statement", name: "CHOICES", check: "option_choice" }],
    args4: [
      { type: "field_optional_number", name: "MIN_VALUE", text: "" },
      { type: "field_optional_number", name: "MAX_VALUE", text: "" },
    ],
    args5: [
      { type: "field_optional_number", name: "MIN_LENGTH", text: "" },
      { type: "field_optional_number", name: "MAX_LENGTH", text: "" },
    ],
    args6: [{ type: "field_choices", name: "CHANNEL_TYPES", text: "", list: "channelTypes" }],
    args7: [{ type: "field_choices", name: "FILE_TYPES", text: "", list: "fileTypes" }],
    previousStatement: "option",
    nextStatement: "option",
    extensions: [NAME_EXTENSION, OPTION_KIND_EXTENSION],
    mutator: TRANSLATIONS_MUTATOR,
    tooltip:
      "Use its value in messages with {option.NAME}. The block shows what its type can be limited with: choices and comma-separated suggestions for texts and numbers, bounds, channel types or file types.",
  },
  {
    type: "command_option_choice",
    args0: [
      { type: "field_input", name: "NAME", text: "Option A" },
      { type: "field_input", name: "VALUE", text: "a" },
    ],
    previousStatement: "option_choice",
    nextStatement: "option_choice",
    mutator: TRANSLATIONS_MUTATOR,
    tooltip: "A fixed choice shown to users for text, number, or decimal options.",
  },
];
