import { CANVAS_ARGS_MUTATOR } from "../collectionSlots.ts";
import { ARCHIVE_DURATIONS } from "./shared.ts";

/** Discord actions: replies, messages, channels, threads, webhooks and more. */
export const actionBlocks = [
  {
    type: "reply",
    args0: [
      { type: "field_multiline_text", name: "CONTENT", text: "Hello {user}!", maxLength: 2000 },
    ],
    args1: [{ type: "field_checkbox", name: "EPHEMERAL", checked: false }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Answer the command or the message.",
  },
  {
    type: "ask_confirmation",
    args0: [
      { type: "field_multiline_text", name: "CONTENT", text: "Are you sure?", maxLength: 2000 },
    ],
    args1: [{ type: "field_checkbox", name: "EPHEMERAL", checked: true }],
    args2: [
      { type: "field_input", name: "YES_LABEL", text: "Confirm" },
      {
        type: "field_dropdown",
        name: "STYLE",
        options: [
          ["red", "danger"],
          ["green", "success"],
          ["blue", "primary"],
          ["grey", "secondary"],
        ],
      },
    ],
    args3: [{ type: "input_statement", name: "THEN", check: "action" }],
    args4: [{ type: "field_input", name: "NO_LABEL", text: "Cancel" }],
    args5: [{ type: "input_statement", name: "ELSE", check: "action" }],
    previousStatement: "action",
    tooltip:
      "Asks the person with two buttons, then runs the actions under the one they click. The run ends with the question: the click starts another one, which counts as an execution and keeps the options, the target and the local variables. Only they can answer, once, within 15 minutes.",
  },
  {
    type: "show_pages",
    args0: [
      { type: "input_value", name: "LIST" },
      { type: "field_number", name: "PER_PAGE", value: 10, min: 1, max: 25, precision: 1 },
    ],
    args1: [
      { type: "field_input", name: "TITLE", text: "List" },
      { type: "field_checkbox", name: "EPHEMERAL", checked: false },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Replies with a list, one item per line, and buttons to turn its pages. Takes a list, or a text such as “sword, shield”. Turning a page does not count as an execution. Only the person who ran the command can turn them, for 15 minutes.",
  },
  {
    type: "reply_rich",
    args0: [{ type: "field_multiline_text", name: "CONTENT", text: "", maxLength: 2000 }],
    args1: [{ type: "field_checkbox", name: "EPHEMERAL", checked: false }],
    args2: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    args3: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    args4: [{ type: "input_statement", name: "POLL", check: "poll" }],
    args5: [{ type: "input_statement", name: "ATTACHMENTS", check: "attachment" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Answer with optional text, embeds, buttons, select menus, poll, and files.",
  },
  {
    type: "defer_interaction",
    args0: [{ type: "field_checkbox", name: "EPHEMERAL", checked: false }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Acknowledge an interaction immediately before slow work. Put it before subsequent actions; a later reply updates the deferred response.",
  },
  {
    type: "followup_interaction",
    args0: [{ type: "field_multiline_text", name: "CONTENT", text: "", maxLength: 2000 }],
    args1: [{ type: "field_checkbox", name: "EPHEMERAL", checked: false }],
    args2: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    args3: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    args4: [{ type: "input_statement", name: "POLL", check: "poll" }],
    args5: [{ type: "input_statement", name: "ATTACHMENTS", check: "attachment" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Send an additional message for the current slash command, button, menu, or modal interaction. It never replaces the initial response.",
  },
  {
    type: "send_message",
    args0: [
      { type: "field_multiline_text", name: "CONTENT", text: "Welcome {user}!", maxLength: 2000 },
    ],
    args1: [{ type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Pick a channel from your server or enter an ID / {template}.",
  },
  {
    type: "send_rich_message",
    args0: [{ type: "field_multiline_text", name: "CONTENT", text: "", maxLength: 2000 }],
    args1: [
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
      { type: "field_input", name: "REPLY_TO", text: "" },
    ],
    args2: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    args3: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    args4: [{ type: "input_statement", name: "POLL", check: "poll" }],
    args5: [{ type: "input_statement", name: "ATTACHMENTS", check: "attachment" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Send a rich message with optional text, embeds, buttons, menus, poll, files, or targeted reply ID.",
  },
  {
    type: "send_temporary_message",
    args0: [
      {
        type: "field_multiline_text",
        name: "CONTENT",
        text: "This message will disappear.",
        maxLength: 2000,
      },
    ],
    args1: [
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
      {
        type: "field_number",
        name: "DELETE_AFTER_SECONDS",
        value: 10,
        min: 1,
        max: 3600,
        precision: 1,
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Posts plain text then automatically deletes it after 1 to 3,600 seconds. The bot needs Manage Messages in the destination channel.",
  },
  {
    type: "transfer_message",
    args0: [
      {
        type: "field_dropdown",
        name: "KIND",
        options: [
          ["quote", "quote"],
          ["copy", "copy"],
          ["forward", "forward"],
        ],
      },
      { type: "field_input", name: "MESSAGE_ID", text: "" },
      { type: "field_discord_resource", name: "SOURCE_CHANNEL_ID", text: "", resource: "channel" },
      {
        type: "field_discord_resource",
        name: "DESTINATION_CHANNEL_ID",
        text: "",
        resource: "channel",
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Read another message and reproduce it safely. Quote preserves attribution and a link; copy reproduces text and attachment URLs; forward includes attribution, a link, and attachment URLs.",
  },
  {
    type: "update_message",
    args0: [{ type: "field_multiline_text", name: "CONTENT", text: "", maxLength: 2000 }],
    args1: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    args2: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Edit the message whose button or menu was clicked. Leave text and embeds empty to only update buttons and menus.",
  },
  {
    type: "edit_original_interaction_response",
    args0: [{ type: "field_multiline_text", name: "CONTENT", text: "Done.", maxLength: 2000 }],
    args1: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    args2: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Replace the response created for this interaction, including embeds and components. The runtime automatically defers the interaction when needed.",
  },
  {
    type: "delete_original_interaction_response",
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Delete the response created for this interaction. The runtime automatically defers the interaction when needed.",
  },
  {
    type: "message_poll",
    args0: [
      { type: "field_input", name: "QUESTION", text: "What should we do?" },
      { type: "field_number", name: "DURATION", value: 24, min: 1, max: 768, precision: 1 },
      { type: "field_checkbox", name: "MULTISELECT", checked: false },
    ],
    args1: [{ type: "input_statement", name: "ANSWERS", check: "poll_answer" }],
    previousStatement: "poll",
    tooltip: "Attach a native Discord poll (1 to 10 answers, up to 32 days).",
  },
  {
    type: "poll_answer",
    args0: [
      { type: "field_input", name: "TEXT", text: "Yes" },
      { type: "field_input", name: "EMOJI", text: "" },
    ],
    previousStatement: "poll_answer",
    nextStatement: "poll_answer",
    tooltip: "One option in a Discord poll (up to 55 characters).",
  },
  {
    type: "message_attachment",
    args0: [
      { type: "field_input", name: "FILENAME", text: "summary.txt" },
      { type: "field_input", name: "CONTENT", text: "Report for {user.name}" },
    ],
    previousStatement: "attachment",
    nextStatement: "attachment",
    tooltip: "Attach a generated text/JSON/CSV file to the message.",
  },
  {
    type: "message_canvas",
    args0: [
      { type: "field_canvas", name: "CANVAS" },
      { type: "field_checkbox", name: "IN_EMBED", checked: false },
    ],
    mutator: CANVAS_ARGS_MUTATOR,
    previousStatement: "attachment",
    nextStatement: "attachment",
    tooltip:
      "Draw an image made in the image editor and send it with the message. The block has a slot for each value the image takes; an empty one uses its default value.",
  },
  {
    type: "pin_message",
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
    tooltip: "Pins a message in a channel. Needs Manage Messages.",
  },
  {
    type: "edit_message",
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
    args1: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    args2: [{ type: "input_statement", name: "COMPONENTS", check: "component" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Edits one of the bot's existing messages by ID.",
  },
  {
    type: "delete_message_by_id",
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
    tooltip: "Deletes any message by channel ID and message ID.",
  },
  {
    type: "clear_reactions",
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
    tooltip: "Clears all reactions from a message, or only one emoji if specified.",
  },
  {
    type: "remove_user_reaction",
    args0: [
      { type: "field_discord_resource", name: "USER_ID", text: "{user.id}", resource: "member" },
      { type: "field_input", name: "EMOJI", text: "👍" },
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
    tooltip:
      "Removes one user's reaction for an emoji. The bot needs Manage Messages in the channel.",
  },
  {
    type: "end_poll",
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
    tooltip: "Ends a native Discord poll immediately.",
  },
  {
    type: "create_invite",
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
    tooltip:
      "Creates a channel invite (0 = unlimited). Use {created.invite.url} or {created.invite.code} in later blocks.",
  },
  {
    type: "delete_invite",
    args0: [
      { type: "field_input", name: "CODE", text: "{invite.code}" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Revokes a server invite by its code (supports {invite.code} and {created.invite.code}).",
  },
  {
    type: "create_scheduled_event",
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
    args1: [
      { type: "field_input", name: "STARTS_AT", text: "" },
      { type: "field_input", name: "DESCRIPTION", text: "" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Creates an external scheduled event. Set an exact Unix start (within 30 days) or use the relative offset. Use {created.event.id} later.",
  },
  {
    type: "update_scheduled_event",
    args0: [
      { type: "field_input", name: "EVENT_ID", text: "{event.id}" },
      { type: "field_input", name: "NAME", text: "Community Event" },
    ],
    args1: [
      { type: "field_input", name: "DESCRIPTION", text: "" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Updates a scheduled event's name and optional description. Supports {event.id} and {created.event.id}.",
  },
  {
    type: "delete_scheduled_event",
    args0: [
      { type: "field_input", name: "EVENT_ID", text: "{event.id}" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Deletes a scheduled event (supports {event.id} and {created.event.id}).",
  },
  {
    type: "create_webhook",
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
    tooltip: "Creates a channel webhook and exposes its ID as {created.webhook.id}.",
  },
  {
    type: "execute_webhook",
    args0: [
      { type: "field_input", name: "WEBHOOK_ID", text: "{created.webhook.id}" },
      {
        type: "field_multiline_text",
        name: "CONTENT",
        text: "Update from {user}",
        maxLength: 2000,
      },
    ],
    args1: [
      { type: "field_input", name: "USERNAME", text: "" },
      { type: "field_input", name: "AVATAR_URL", text: "" },
      { type: "field_input", name: "THREAD_ID", text: "" },
    ],
    args2: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Posts a message through a webhook on this server (supports {created.webhook.id} and optional thread ID such as {created.channel.id}).",
  },
  {
    type: "update_webhook",
    args0: [
      { type: "field_input", name: "WEBHOOK_ID", text: "{created.webhook.id}" },
      { type: "field_input", name: "NAME", text: "Relay" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "",
        resource: "channel",
      },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Updates a webhook name and optionally moves it to another channel (supports {created.webhook.id}).",
  },
  {
    type: "delete_webhook",
    args0: [
      { type: "field_input", name: "WEBHOOK_ID", text: "{created.webhook.id}" },
      { type: "field_input", name: "REASON", text: "" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Deletes a webhook belonging to this server (supports {created.webhook.id}).",
  },
  {
    type: "create_stage_instance",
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
    tooltip: "Starts a live Stage instance in a Stage channel (topic up to 120 characters).",
  },
  {
    type: "update_stage_instance",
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
    tooltip: "Updates the topic of an active Stage instance.",
  },
  {
    type: "delete_stage_instance",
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
    tooltip: "Ends the active Stage instance in a Stage channel.",
  },
  {
    type: "update_channel",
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
    tooltip:
      "Updates a channel's name, topic, or slowmode delay (leave name/topic blank or slowmode as keep to preserve them).",
  },
  {
    type: "trigger_typing",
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
    tooltip: "Shows the bot typing indicator in a channel for ~10 seconds.",
  },
  {
    type: "unpin_message",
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
    tooltip: "Unpins a message in a channel. Needs Manage Messages.",
  },
  {
    type: "publish_message",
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
    tooltip: "Crossposts an announcement channel message to following servers.",
  },
  {
    type: "bulk_delete_messages",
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
    tooltip: "Deletes 2 to 100 recent messages (under 14 days old). Needs Manage Messages.",
  },
  {
    type: "create_thread_from_message",
    args0: [
      { type: "field_input", name: "NAME", text: "Discussion" },
      { type: "field_dropdown", name: "ARCHIVE", options: ARCHIVE_DURATIONS },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Starts a public thread on the triggering or right-clicked message.",
  },
  {
    type: "create_thread",
    args0: [
      { type: "field_input", name: "NAME", text: "New thread" },
      {
        type: "field_discord_resource",
        name: "CHANNEL_ID",
        text: "{channel.id}",
        resource: "channel",
      },
    ],
    args1: [
      { type: "field_checkbox", name: "PRIVATE", checked: false },
      { type: "field_dropdown", name: "ARCHIVE", options: ARCHIVE_DURATIONS },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Creates a public or private thread inside a text or announcement channel.",
  },
  {
    type: "create_forum_post",
    args0: [
      { type: "field_input", name: "TITLE", text: "New topic" },
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
    ],
    args1: [{ type: "field_input", name: "CONTENT", text: "Started by {user}" }],
    args2: [{ type: "input_statement", name: "EMBEDS", check: "embed" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Creates a new post in a forum or media channel.",
  },
  {
    type: "join_thread",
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
    tooltip: "Makes the bot join the thread.",
  },
  {
    type: "create_channel",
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
    tooltip:
      "Creates a new channel in the server. Leave category or topic blank if optional. Use {created.channel.id} or {created.channel} in later blocks.",
  },
  {
    type: "create_temporary_voice",
    args0: [
      { type: "field_input", name: "NAME", text: "🔊 {user.name}" },
      {
        type: "field_discord_resource",
        name: "CATEGORY_ID",
        text: "",
        resource: "channel",
      },
      {
        type: "field_number",
        name: "USER_LIMIT",
        value: 0,
        min: 0,
        max: 99,
        precision: 1,
      },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      'Creates a voice channel for the member who just joined voice and moves them in it. The channel is deleted as soon as it is empty. Use it under "when a member joins voice channel" with the channel members join to get their own. The limit is a number of members, 0 for none. Up to 50 at a time per server. {created.channel} is the new channel.',
  },
  {
    type: "delete_channel",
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
    tooltip: "Deletes a channel or thread (supports {created.channel.id}).",
  },
  {
    type: "set_channel_permission",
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
    tooltip: "Applies or resets a permission override for a role or member on a channel.",
  },
  {
    type: "update_thread",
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
    tooltip: "Updates a thread's name, archived status, or lock state.",
  },
  {
    type: "add_thread_member",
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
    tooltip: "Adds a member to a thread.",
  },
  {
    type: "remove_thread_member",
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
    tooltip: "Removes a member from a thread.",
  },
];
