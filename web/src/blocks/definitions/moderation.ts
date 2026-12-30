/** Roles, members, moderation and AutoMod. */
export const moderationBlocks = [
  {
    type: "add_role",
    args0: [{ type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Pick a role or enter {option.role} / {selected}. The bot's role must be above it.",
  },
  {
    type: "remove_role",
    args0: [{ type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Pick a role or enter {option.role} / {selected}. The bot's role must be above it.",
  },
  {
    type: "set_member_role",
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
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Adds or removes a role for any member ID ({user.id}, {option.member}, {target.id}). Supports {created.role.id}.",
  },
  {
    type: "create_role",
    args0: [
      { type: "field_input", name: "NAME", text: "New Role" },
      { type: "field_hex_color", name: "COLOR", text: "" },
      { type: "field_checkbox", name: "HOIST", checked: false },
      { type: "field_checkbox", name: "MENTIONABLE", checked: false },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Creates a server role (optional #RRGGBB color). Use {created.role.id} or {created.role} in later blocks.",
  },
  {
    type: "update_role",
    args0: [
      { type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" },
      { type: "field_input", name: "NAME", text: "Updated Role" },
      { type: "field_hex_color", name: "COLOR", text: "" },
      { type: "field_checkbox", name: "HOIST", checked: false },
      { type: "field_checkbox", name: "MENTIONABLE", checked: false },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Updates a role's name, optional color, member-list display and mentionability. Supports {created.role.id}.",
  },
  {
    type: "set_role_position",
    args0: [
      { type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" },
      { type: "field_number", name: "POSITION", value: 1, min: 1, max: 249, precision: 1 },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Moves a role in the server hierarchy. Position 1 is immediately above @everyone; Discord enforces the bot's role hierarchy. Supports {created.role.id}.",
  },
  {
    type: "delete_role",
    args0: [{ type: "field_discord_resource", name: "ROLE_ID", text: "", resource: "role" }],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Deletes a server role (supports {created.role.id}).",
  },
  {
    type: "create_guild_sticker",
    args0: [{ type: "field_input", name: "NAME", text: "celebrate" }],
    args1: [
      { type: "field_input", name: "DESCRIPTION", text: "A celebration sticker" },
      { type: "field_input", name: "TAGS", text: "celebrate,party" },
    ],
    args2: [{ type: "field_multiline_text", name: "FILE_BASE64", text: "", maxLength: 699_052 }],
    args3: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Creates a server sticker from a Base64 file up to 512 KiB. The bot needs Manage Expressions.",
  },
  {
    type: "update_guild_sticker",
    args0: [
      { type: "field_input", name: "STICKER_ID", text: "{created.sticker.id}" },
      { type: "field_input", name: "NAME", text: "celebrate" },
    ],
    args1: [
      { type: "field_input", name: "DESCRIPTION", text: "A celebration sticker" },
      { type: "field_input", name: "TAGS", text: "celebrate,party" },
    ],
    args2: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Updates a server sticker's name, description and tags. Supports {created.sticker.id}; the bot needs Manage Expressions.",
  },
  {
    type: "create_guild_emoji",
    args0: [{ type: "field_input", name: "NAME", text: "party" }],
    args1: [{ type: "field_multiline_text", name: "IMAGE", text: "", maxLength: 10_000_000 }],
    args2: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Creates a custom server emoji from a PNG, JPEG, WebP, or GIF base64 data URI and exposes {created.emoji.id}. The bot needs Manage Expressions.",
  },
  {
    type: "delete_guild_emoji",
    args0: [{ type: "field_input", name: "EMOJI_ID", text: "{created.emoji.id}" }],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Deletes a custom server emoji by ID (supports {created.emoji.id}). The bot needs Manage Expressions.",
  },
  {
    type: "update_guild_emoji",
    args0: [
      { type: "field_input", name: "EMOJI_ID", text: "{created.emoji.id}" },
      { type: "field_input", name: "NAME", text: "party" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Renames a custom server emoji (supports {created.emoji.id}). The bot needs Manage Expressions.",
  },
  {
    type: "delete_guild_sticker",
    args0: [{ type: "field_input", name: "STICKER_ID", text: "{created.sticker.id}" }],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Deletes a server sticker by ID (supports {created.sticker.id}). The bot needs Manage Expressions.",
  },
  {
    type: "update_guild",
    args0: [{ type: "field_input", name: "NAME", text: "My Community" }],
    args1: [{ type: "field_multiline_text", name: "ICON", text: "", maxLength: 10_000_000 }],
    args2: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Changes the current server name and/or icon. Icon must be a data:image/png|jpeg|webp|gif;base64,... URI. The bot needs Manage Server.",
  },
  {
    type: "update_guild_widget",
    args0: [{ type: "field_checkbox", name: "ENABLED", checked: true }],
    args1: [
      {
        type: "field_dropdown",
        name: "CHANNEL_MODE",
        options: [
          ["keep current", "keep"],
          ["set to", "set"],
          ["clear", "clear"],
        ],
      },
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
    ],
    args2: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Enables or disables the public server widget and optionally sets or clears its invitation channel. The bot needs Manage Server.",
  },
  {
    type: "update_guild_rules_channel",
    args0: [
      {
        type: "field_dropdown",
        name: "CHANNEL_MODE",
        options: [
          ["to", "set"],
          ["clear", "clear"],
        ],
      },
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Sets or clears the Community server rules channel. Discord enforces the Community server requirement; the bot needs Manage Server.",
  },
  {
    type: "update_guild_public_updates_channel",
    args0: [
      {
        type: "field_dropdown",
        name: "CHANNEL_MODE",
        options: [
          ["to", "set"],
          ["clear", "clear"],
        ],
      },
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Sets or clears the Community server public updates channel. Discord enforces the Community server requirement; the bot needs Manage Server.",
  },
  {
    type: "update_guild_system_channel",
    args0: [
      {
        type: "field_dropdown",
        name: "CHANNEL_MODE",
        options: [
          ["to", "set"],
          ["clear", "clear"],
        ],
      },
      { type: "field_discord_resource", name: "CHANNEL_ID", text: "", resource: "channel" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Sets or clears the server system channel for Discord system messages. The bot needs Manage Server.",
  },
  {
    type: "timeout_member",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
      { type: "field_number", name: "MINUTES", value: 10, min: 1, max: 2_419_200, precision: 1 },
      {
        type: "field_dropdown",
        name: "UNIT",
        options: [
          ["minutes", "minutes"],
          ["seconds", "seconds"],
          ["hours", "hours"],
          ["days", "days"],
        ],
      },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Prevents a member from communicating for up to 28 days. Use {user.id}, {target.id}, or {option.member}. The bot needs Moderate Members.",
  },
  {
    type: "kick_member",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Removes a member from the server. Use {user.id}, {target.id}, or {option.member}. The bot needs Kick Members.",
  },
  {
    type: "ban_member",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Bans a member from the server. Use {user.id}, {target.id}, or {option.member}. The bot needs Ban Members.",
  },
  {
    type: "warn_member",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Records a warning against a member of the server, with its reason, its date and who gave it. The member must be named by the event: who triggered it, its target, or a member typed or chosen, such as {option.member}.",
  },
  {
    type: "remove_warning",
    args0: [
      { type: "input_value", name: "NUMBER" },
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    inputsInline: true,
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Erases one warning of a member, from the number shown in the list of warnings. The run fails when there is no such warning.",
  },
  {
    type: "clear_warnings",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Erases every warning of a member on the server.",
  },
  {
    type: "warning_count",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    tooltip:
      "How many warnings a member has on the server, with those given earlier in the same run. Compare it to punish at the third one.",
  },
  {
    type: "warning_list",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
      {
        type: "field_dropdown",
        name: "FORMAT",
        options: [
          ["lines ready to show", "lines"],
          ["details to read", "details"],
        ],
      },
    ],
    tooltip:
      "The warnings of a member, oldest first. As lines, each item has the number, date, moderator and reason, ready for “show a list in pages”. As details, each item is {number, reason, moderator_id, timestamp}.",
  },
  {
    type: "unban_user",
    args0: [
      { type: "field_discord_resource", name: "USER_ID", text: "{user.id}", resource: "member" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Removes a ban for a user ID on the server. The bot needs Ban Members.",
  },
  {
    type: "remove_timeout",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Clears a member's communication timeout.",
  },
  {
    type: "set_nickname",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
      { type: "field_input", name: "NICKNAME", text: "" },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Changes a member's nickname (leave blank to reset it).",
  },
  {
    type: "moderate_voice",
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
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Server-mutes, deafens, disconnects, or moves a member in voice. Destination channel is required for move.",
  },
  {
    type: "create_automod_rule",
    args0: [
      { type: "field_input", name: "NAME", text: "Blocked words" },
      { type: "field_input", name: "KEYWORDS", text: "spam, scam" },
    ],
    args1: [
      { type: "field_input", name: "CUSTOM_MESSAGE", text: "" },
      { type: "field_discord_resource", name: "ALERT_CHANNEL_ID", text: "", resource: "channel" },
    ],
    args2: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Creates a keyword-blocking AutoMod rule (comma-separated keywords) with optional alert channel.",
  },
  {
    type: "update_automod_rule",
    args0: [
      { type: "field_input", name: "RULE_ID", text: "" },
      { type: "field_input", name: "NAME", text: "Blocked words" },
      { type: "field_checkbox", name: "ENABLED", checked: true },
    ],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Updates an AutoMod rule's name and enabled state without changing its keywords or actions.",
  },
  {
    type: "delete_automod_rule",
    args0: [{ type: "field_input", name: "RULE_ID", text: "" }],
    args1: [{ type: "field_input", name: "REASON", text: "" }],
    previousStatement: "action",
    nextStatement: "action",
    tooltip: "Deletes an AutoMod rule by ID.",
  },
  {
    type: "delete_triggering_message",
    previousStatement: "action",
    nextStatement: "action",
    tooltip:
      "Deletes the message that matched a message trigger. The bot needs Manage Messages in that channel.",
  },
  {
    type: "direct_message_member",
    args0: [
      { type: "field_discord_resource", name: "MEMBER_ID", text: "{user.id}", resource: "member" },
    ],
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
    tooltip: "Sends a private message. Use {user.id}, {target.id}, or {option.member}.",
  },
];
