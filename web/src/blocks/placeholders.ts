export interface PlaceholderEntry {
  token: string;
  category:
    | "User & Role"
    | "Channel & Message"
    | "Command & UI"
    | "Created Resources"
    | "Variables";
  description: string;
  example: string;
}

export const PLACEHOLDER_ENTRIES: readonly PlaceholderEntry[] = [
  {
    token: "{user}",
    category: "User & Role",
    description: "Mention of the triggering user",
    example: "<@123456789>",
  },
  {
    token: "{user.name}",
    category: "User & Role",
    description: "Username or display name of the user",
    example: "alice",
  },
  {
    token: "{user.id}",
    category: "User & Role",
    description: "Snowflake ID of the triggering user",
    example: "100000000000000001",
  },
  {
    token: "{user.tag}",
    category: "User & Role",
    description: "Discord account username, with a legacy #discriminator when Discord provides one",
    example: "alice#0420",
  },
  {
    token: "{user.avatar}",
    category: "User & Role",
    description: "CDN URL for the triggering user's avatar, with Discord's default avatar fallback",
    example: "https://cdn.discordapp.com/avatars/100000000000000001/hash.png?size=1024",
  },
  {
    token: "{user.is_bot}",
    category: "User & Role",
    description: "Whether the triggering Discord account is a bot",
    example: "false",
  },
  {
    token: "{user.created_timestamp}",
    category: "User & Role",
    description: "Discord account creation time as a Unix timestamp, derived from its snowflake ID",
    example: "1420070400",
  },
  {
    token: "{target}",
    category: "User & Role",
    description: "Target user mention (user context / member events)",
    example: "<@987654321>",
  },
  {
    token: "{target.id}",
    category: "User & Role",
    description: "Target user Snowflake ID",
    example: "987654321012345678",
  },
  {
    token: "{role}",
    category: "User & Role",
    description: "Mention of the relevant or triggering role",
    example: "@Moderators",
  },
  {
    token: "{role.name}",
    category: "User & Role",
    description: "Name of the role without mention ping",
    example: "Moderators",
  },
  {
    token: "{channel}",
    category: "Channel & Message",
    description: "Mention link to the current channel",
    example: "<#123456789>",
  },
  {
    token: "{channel.id}",
    category: "Channel & Message",
    description: "Snowflake ID of the current channel",
    example: "123456789012345678",
  },
  {
    token: "{channel.name}",
    category: "Channel & Message",
    description: "Name of the current channel",
    example: "general",
  },
  {
    token: "{channel.type}",
    category: "Channel & Message",
    description: "Discord type of the current channel when supplied by the event",
    example: "GuildText",
  },
  {
    token: "{channel.topic}",
    category: "Channel & Message",
    description: "Topic of the current channel when Discord supplied its full channel object",
    example: "Read the rules",
  },
  {
    token: "{channel.parent_id}",
    category: "Channel & Message",
    description: "Parent category or thread channel ID when supplied by Discord",
    example: "123456789012345678",
  },
  {
    token: "{channel.nsfw}",
    category: "Channel & Message",
    description: "Whether Discord marked the current channel as NSFW when supplied by the event",
    example: "false",
  },
  {
    token: "{message.id}",
    category: "Channel & Message",
    description: "ID of the triggering message",
    example: "222222222222222222",
  },
  {
    token: "{message.content}",
    category: "Channel & Message",
    description: "Text content of the triggering message",
    example: "hello world",
  },
  {
    token: "{message.author}",
    category: "Channel & Message",
    description: "Mention of the triggering or source message author",
    example: "<@123456789012345678>",
  },
  {
    token: "{message.author.id}",
    category: "Channel & Message",
    description: "ID of the triggering or source message author",
    example: "123456789012345678",
  },
  {
    token: "{message.author.name}",
    category: "Channel & Message",
    description: "Display name of the triggering or source message author",
    example: "Ada",
  },
  {
    token: "{message.author.tag}",
    category: "Channel & Message",
    description: "Discord tag of the triggering or source message author",
    example: "Ada#0042",
  },
  {
    token: "{message.author.avatar}",
    category: "Channel & Message",
    description: "Avatar CDN URL of the triggering or source message author",
    example: "https://cdn.discordapp.com/avatars/123456789012345678/hash.png",
  },
  {
    token: "{message.jump_url}",
    category: "Channel & Message",
    description:
      "Direct Discord link to the triggering message, available for messages in a server",
    example:
      "https://discord.com/channels/111222333444555666/123456789012345679/123456789012345678",
  },
  {
    token: "{emoji}",
    category: "Channel & Message",
    description: "Emoji used in a reaction trigger",
    example: "👍",
  },
  {
    token: "{option.NAME}",
    category: "Command & UI",
    description: "Slash command option value (replace NAME)",
    example: "{option.reason}",
  },
  {
    token: "{selected}",
    category: "Command & UI",
    description: "Chosen value from a select menu",
    example: "billing",
  },
  {
    token: "{modal.ID}",
    category: "Command & UI",
    description: "Submitted modal field value (replace ID)",
    example: "{modal.summary}",
  },
  {
    token: "{created.channel}",
    category: "Created Resources",
    description: "Mention link to a channel created earlier in this flow",
    example: "<#333333333>",
  },
  {
    token: "{created.channel.id}",
    category: "Created Resources",
    description: "ID of a created channel (useful in channel ID fields)",
    example: "333333333333333333",
  },
  {
    token: "{created.role}",
    category: "Created Resources",
    description: "Mention of a role created earlier in this flow",
    example: "@Ticket Access",
  },
  {
    token: "{created.role.id}",
    category: "Created Resources",
    description: "ID of a created role",
    example: "444444444444444444",
  },
  {
    token: "{created.invite.code}",
    category: "Created Resources",
    description: "Invite code created in this flow",
    example: "abcXYZ",
  },
  {
    token: "{created.invite.url}",
    category: "Created Resources",
    description: "Full discord.gg invite URL created in this flow",
    example: "https://discord.gg/abcXYZ",
  },
  {
    token: "{created.event.id}",
    category: "Created Resources",
    description: "Scheduled event ID created in this flow",
    example: "555555555555555555",
  },
  {
    token: "{created.webhook.id}",
    category: "Created Resources",
    description: "Webhook ID created earlier in this flow",
    example: "666666666666666666",
  },
  {
    token: "{created.task.id}",
    category: "Created Resources",
    description: "UUID of a dynamic task scheduled earlier in this flow",
    example: "8cb4f0e2-90fb-4b54-a802-cc8fb95ebf86",
  },
  {
    token: "{http.status}",
    category: "Created Resources",
    description: "HTTP status code returned by the latest HTTP request step",
    example: "200",
  },
  {
    token: "{http.ok}",
    category: "Created Resources",
    description: "Whether the latest HTTP request succeeded (true for 2xx, else false)",
    example: "true",
  },
  {
    token: "{http.body}",
    category: "Created Resources",
    description: "Raw text response body from the latest HTTP request (truncated to 1900 chars)",
    example: '{"status":"ok"}',
  },
  {
    token: "{http.json.PATH}",
    category: "Created Resources",
    description:
      "Extracts a nested JSON value by dot path (e.g. {http.json.user.name} or {http.json.items.0.id})",
    example: "{http.json.current.temp_c}",
  },
  {
    token: "{http.header.NAME}",
    category: "Created Resources",
    description:
      "Reads a non-sensitive HTTP response header by name (for example {http.header.ETag}); authorization and cookie headers are never exposed",
    example: "{http.header.ETag}",
  },
  {
    token: "{discord.read.json.PATH}",
    category: "Created Resources",
    description:
      "Reads the latest Discord lookup result by JSON path, e.g. {discord.read.json.id} or {discord.read.json.value.name}",
    example: "{discord.read.json.name}",
  },
  {
    token: "{discord.read.count}",
    category: "Created Resources",
    description: "Member or online-member count from the latest Discord lookup",
    example: "42",
  },
  {
    token: "{discord.read.found}",
    category: "Created Resources",
    description: "Whether the latest Discord name lookup found an exact match",
    example: "true",
  },
  {
    token: "{webhook.name}",
    category: "Created Resources",
    description: "Slug name of the incoming webhook trigger that received the request",
    example: "orders",
  },
  {
    token: "{webhook.method}",
    category: "Created Resources",
    description: "HTTP method of the incoming webhook request",
    example: "POST",
  },
  {
    token: "{webhook.body}",
    category: "Created Resources",
    description: "Raw UTF-8 body of the incoming webhook request",
    example: '{"event":"order.created"}',
  },
  {
    token: "{webhook.json.PATH}",
    category: "Created Resources",
    description:
      "Extracts a nested JSON value from an incoming webhook body by path (e.g. {webhook.json.order.id} or {webhook.json.items.0.sku})",
    example: "{webhook.json.order.id}",
  },
  {
    token: "{webhook.header.NAME}",
    category: "Created Resources",
    description:
      "Reads a non-sensitive incoming webhook HTTP header (case-insensitive, e.g. {webhook.header.x-github-event})",
    example: "{webhook.header.x-github-event}",
  },
  {
    token: "{webhook.query.NAME}",
    category: "Created Resources",
    description: "Reads a URL query parameter from the incoming webhook request",
    example: "{webhook.query.source}",
  },
  {
    token: "{audit.action}",
    category: "Channel & Message",
    description: "Audit log action type (e.g. MemberBanAdd, ChannelUpdate)",
    example: "MemberBanAdd",
  },
  {
    token: "{audit.target_id}",
    category: "Channel & Message",
    description: "Target ID affected by the audit log entry",
    example: "987654321012345678",
  },
  {
    token: "{audit.reason}",
    category: "Channel & Message",
    description: "Audit log moderation reason if provided",
    example: "Spamming links",
  },
  {
    token: "{stage.topic}",
    category: "Channel & Message",
    description: "Topic of a Stage instance trigger",
    example: "Community Town Hall",
  },
  {
    token: "{expression.count}",
    category: "Channel & Message",
    description: "Current total of server emojis or stickers after update",
    example: "42",
  },
  {
    token: "{now.unix}",
    category: "Channel & Message",
    description: "Current event time as Unix timestamp seconds (usable inside <t:{now.unix}:R>)",
    example: "1735689600",
  },
  {
    token: "{event.timestamp}",
    category: "Channel & Message",
    description: "Current event time as Unix timestamp seconds",
    example: "1735689600",
  },
  {
    token: "{cooldown.remaining}",
    category: "Variables",
    description: "Whole seconds remaining inside an active cooldown branch",
    example: "42",
  },
  {
    token: "{cooldown.until}",
    category: "Variables",
    description: "Dynamic Discord countdown (<t:UNIX:R>) when an active cooldown ends",
    example: "<t:1735689900:R>",
  },
  {
    token: "{var:NAME}",
    category: "Variables",
    description: "Reads a local variable from the current flow",
    example: "{var:step_count}",
  },
  {
    token: "{bot:NAME}",
    category: "Variables",
    description: "Reads a persistent variable shared by every server using this bot",
    example: "{bot:maintenance_mode}",
  },
  {
    token: "{guild:NAME}",
    category: "Variables",
    description: "Reads a persistent variable for the current server",
    example: "{guild:ticket_counter}",
  },
  {
    token: "{channel:NAME}",
    category: "Variables",
    description: "Reads a persistent variable for the current channel",
    example: "{channel:topic_count}",
  },
  {
    token: "{member:NAME}",
    category: "Variables",
    description: "Reads a persistent per-member variable",
    example: "{member:xp}",
  },
  {
    token: "{user:NAME}",
    category: "Variables",
    description: "Reads a persistent variable for the Discord user across servers",
    example: "{user:profile_color}",
  },
  {
    token: "{message:NAME}",
    category: "Variables",
    description: "Reads a persistent variable for the current message",
    example: "{message:reaction_count}",
  },
  {
    token: "{server:NAME}",
    category: "Variables",
    description:
      "Legacy spelling for a persistent per-server variable; use {guild:NAME} in new flows",
    example: "{server:ticket_counter}",
  },
];
