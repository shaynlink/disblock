/** The free Discord tools in English: a chunk of its own, loaded by the English tool pages only. */
import type { ToolsCopy } from "./toolsData.ts";

export const TOOLS_EN: ToolsCopy = {
  index: {
    seo: {
      title: "Free Discord tools — Embed builder, permissions, timestamps | Disblock",
      description:
        "Free Discord tools that run in your browser: an embed builder with live preview, a permissions calculator with invite links, a timestamp generator and a text formatting preview.",
    },
    hero: {
      eyebrow: "Free Discord tools",
      title: "Small tools for Discord, free and in your browser",
      subtitle:
        "Build an embed, work out a bot's permissions, write a timestamp everyone reads in their own time zone, check how a message will look. No sign-in, nothing sent anywhere.",
    },
    open: (name) => `Open the ${name}`,
  },
  common: {
    breadcrumb: "Tools",
    browserOnly: "Runs entirely in your browser: nothing you type is sent to Disblock or Discord.",
    toolLabel: (name) => name,
    faqHeading: "Questions",
    relatedHeading: "Go further",
    relatedDocs: "Documentation",
    relatedTemplates: "Templates that use it",
    allTools: "All tools",
    docTitles: {
      "getting-started": "Create and host your first bot",
      "block-editor": "Tour of the block editor",
      triggers: "Triggers: commands, components and events",
      "logic-and-variables": "Logic and saved variables",
      "messages-and-placeholders": "Messages, embeds and placeholders",
      "testing-and-activity": "Test, simulate and read activity",
      "discord-setup": "Intents, permissions and HTTP interactions",
      "plans-and-billing": "Plans, limits and billing",
      "security-and-data": "Security and your data",
      troubleshooting: "Troubleshooting",
    },
    copy: "Copy",
    copied: "Copied",
    cta: {
      title: "Build this into a bot with Disblock",
      subtitle:
        "Disblock turns what you make here into a Discord bot you build with blocks and that we host for you. Free bots run on interactions and never sleep.",
      button: "Start free with Discord",
      templates: "Browse templates",
    },
  },
  tools: {
    "discord-embed-builder": {
      name: "Embed builder",
      summary:
        "Design a Discord embed with a live preview, export it as JSON, or send it to a Disblock bot.",
      seoTitle: "Discord Embed Builder — Free, with live preview and JSON | Disblock",
      seoDescription:
        "Build Discord embeds with a live preview: author, title, fields, colour, images, footer and buttons. Copy the JSON for a bot or webhook, or open it in Disblock.",
      hero: {
        eyebrow: "Free tool",
        title: "Discord embed builder",
        subtitle:
          "Fill in the embed on the left and watch it render as Discord shows it. Every field counts its characters against Discord's limits, and the JSON is ready for a bot or a webhook.",
      },
      sections: [
        {
          id: "what-is-an-embed",
          heading: "What a Discord embed is",
          blocks: [
            {
              type: "p",
              text: "An embed is the card with a coloured bar that bots and webhooks attach to a message. It holds an **author**, a **title** that can link somewhere, a **description**, up to 25 **fields**, a **thumbnail**, a large **image** and a **footer** with an optional timestamp. Members cannot send embeds themselves: only bots and webhooks can.",
            },
            {
              type: "p",
              text: "Text inside an embed supports Discord's formatting, links included: `[label](https://example.com)` becomes a link in the description and in field values. Mentions show, but they do not ping anyone from inside an embed.",
            },
          ],
        },
        {
          id: "limits",
          heading: "Discord's embed limits",
          blocks: [
            {
              type: "table",
              head: ["Part", "Limit"],
              rows: [
                ["Title", "256 characters"],
                ["Description", "4,096 characters"],
                ["Fields", "25 per embed"],
                ["Field name / value", "256 / 1,024 characters"],
                ["Author name", "256 characters"],
                ["Footer text", "2,048 characters"],
                ["All text of all embeds in a message", "6,000 characters"],
                ["Embeds per message", "10"],
                ["Message content", "2,000 characters"],
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "Over a limit, Discord refuses the whole message",
              text: "It does not cut the text for you. The builder turns a counter red as soon as a part is too long, so you can fix it before a bot tries to send it.",
            },
          ],
        },
        {
          id: "use-the-json",
          heading: "Use the JSON",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "For a bot",
                  text: "The JSON is the body of Discord's **Create Message** call: `content`, `embeds` and `components`. Pass it as is to your library's send method.",
                },
                {
                  title: "For a webhook",
                  text: "Post the same JSON to a channel webhook URL. A channel webhook cannot send buttons that run a bot's code, so leave buttons out for it.",
                },
                {
                  title: "In Disblock",
                  text: "**Open in Disblock** adds the message to one of your bots as a **reply with embed** block, ready to run from a slash command. Placeholders such as `{user}` work there; plain Discord JSON shows them as written.",
                },
              ],
            },
          ],
        },
      ],
      faq: [
        {
          question: "Is the embed builder free?",
          answer:
            "Yes. It runs entirely in your browser, needs no account and sends nothing to Disblock or Discord.",
        },
        {
          question: "Why is the colour an integer in the JSON?",
          answer:
            "Discord's API reads an embed's colour as a decimal integer: #5865F2 is 5793266. The builder converts it for you, and reads it back when you import JSON.",
        },
        {
          question: "Can I import an embed I already have?",
          answer:
            "Yes: paste a message's JSON, or a single embed object, in the import box. The builder keeps the first embed and the message's action buttons.",
        },
        {
          question: "Does a Disblock bot add anything to my embed?",
          answer:
            'On the Free plan, Disblock adds a small "Made with Disblock" mention to the footer of a message\'s last embed. Pro, Ultra and Max remove it.',
        },
      ],
    },
    "discord-permissions-calculator": {
      name: "Permissions calculator",
      summary:
        "Tick Discord permissions to get their integer, decode an integer, and build a bot invite link.",
      seoTitle: "Discord Permissions Calculator & Bot Invite Link Generator | Disblock",
      seoDescription:
        "Calculate a Discord permissions integer from checkboxes, decode any permissions number, and generate a bot invite link with the right scopes. Free, in your browser.",
      hero: {
        eyebrow: "Free tool",
        title: "Discord permissions calculator",
        subtitle:
          "Tick the permissions a bot needs to get the integer Discord expects, or paste an integer to see what it grants. Then build the invite link that asks for exactly those.",
      },
      sections: [
        {
          id: "how-it-works",
          heading: "How Discord stores permissions",
          blocks: [
            {
              type: "p",
              text: "Each Discord permission is one bit of a large number. **View Channels** is bit 10 (1,024), **Send Messages** is bit 11 (2,048), and a set of permissions is the sum of its bits: View Channels and Send Messages together are 3,072. Discord's API writes that number as a string, because it no longer fits in some languages' integers.",
            },
            {
              type: "p",
              text: "The calculator lists every permission Discord documents, grouped the way the server settings group them, and works in both directions: ticking boxes writes the integer, typing an integer ticks the boxes.",
            },
          ],
        },
        {
          id: "invite-links",
          heading: "Build the invite link",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "Copy the application ID",
                  text: "In the [Discord Developer Portal](https://discord.com/developers/applications), open your application: the **Application ID** is on its General Information page.",
                },
                {
                  title: "Keep both scopes",
                  text: "`bot` adds the bot user with its permissions; `applications.commands` lets it register slash commands. A bot needs both.",
                },
                {
                  title: "Open the link",
                  text: "Discord asks which server to add the bot to and shows the permissions you chose. Whoever adds it needs the **Manage Server** permission there.",
                },
              ],
            },
          ],
        },
        {
          id: "least-privilege",
          heading: "Ask for as little as possible",
          blocks: [
            {
              type: "callout",
              tone: "warning",
              title: "Avoid Administrator",
              text: "**Administrator** grants every permission and ignores channel overrides. If the bot's token ever leaks, whoever holds it controls the server. Ask for the permissions the bot uses instead.",
            },
            {
              type: "p",
              text: "A role can only manage roles below it, and a bot cannot give a permission it does not have. When a moderation or role command fails, check the bot's role position as well as its permissions: see [troubleshooting](troubleshooting).",
            },
          ],
        },
      ],
      faq: [
        {
          question: "What does permissions=8 mean in an invite link?",
          answer:
            "8 is bit 3 alone: Administrator. The bot would get every permission on the server, which is rarely what it needs.",
        },
        {
          question: "Why do some numbers show unknown bits?",
          answer:
            "Bits Discord has not assigned, or has retired, match no permission. Discord ignores them; the calculator shows them so you can remove them.",
        },
        {
          question: "Can I change a bot's permissions after inviting it?",
          answer:
            "Yes: edit the bot's role in the server settings, or open a new invite link with other permissions. The link only sets the role Discord creates for the bot.",
        },
        {
          question: "Which permissions does a Disblock bot ask for?",
          answer:
            "Every Disblock bot asks for View Channels, Send Messages, Add Reactions, Read Message History and Manage Roles, plus what its blocks need. Its settings page builds the link for you.",
        },
      ],
    },
    "discord-timestamp-generator": {
      name: "Timestamp generator",
      summary:
        "Pick a date and time and get Discord's <t:…> codes, shown to each reader in their own time zone.",
      seoTitle: "Discord Timestamp Generator — Dynamic <t:> times | Disblock",
      seoDescription:
        "Generate Discord timestamps: pick a date and time, copy the <t:unix:style> code, and every member sees it in their own time zone and language. All seven styles.",
      hero: {
        eyebrow: "Free tool",
        title: "Discord timestamp generator",
        subtitle:
          "Pick a date and a time in your time zone. Copy one of the seven codes, paste it in a message, and each member reads it in their own time zone and language.",
      },
      sections: [
        {
          id: "how-it-works",
          heading: "How Discord timestamps work",
          blocks: [
            {
              type: "p",
              text: "A Discord timestamp is a code such as `<t:1767225600:F>`: the moment as a Unix time (seconds since 1 January 1970, UTC) and a letter for the style. Discord replaces it with a date written for whoever reads it, so an event at 20:00 in Paris shows as 14:00 in New York.",
            },
            {
              type: "p",
              text: 'Without a style letter, Discord uses `f`, the short date and time. `R` counts up or down live: "in 3 hours", then "2 minutes ago".',
            },
          ],
        },
        {
          id: "where",
          heading: "Where timestamps work",
          blocks: [
            {
              type: "list",
              items: [
                "In messages, from members, bots and webhooks.",
                "In embed descriptions and field values. Embed footers and author names are plain text and show the code as written.",
                "In a bot's slash command replies: a Disblock **reply** block takes the code like any other text.",
              ],
            },
          ],
        },
      ],
      faq: [
        {
          question: "Which time zone does the generator use?",
          answer:
            "Yours, as your browser reports it. The code itself holds no time zone: it is a single moment, which Discord shows in each reader's own zone.",
        },
        {
          question: "What is the difference between f and F?",
          answer:
            'f is the short date and time, "1 January 2027 20:00". F adds the weekday, "Friday, 1 January 2027 20:00". The exact wording follows each reader\'s language.',
        },
        {
          question: "Can a bot write the current time?",
          answer:
            "Yes. In Disblock, write `<t:{now.unix}:R>` in a message, or use the **Discord timestamp** value block: the time is filled in when the message is sent.",
        },
      ],
    },
    "discord-text-formatting": {
      name: "Text formatting preview",
      summary:
        "Type Discord Markdown and see the message as Discord draws it: bold, spoilers, headings, lists, code.",
      seoTitle: "Discord Text Formatting & Markdown Preview | Disblock",
      seoDescription:
        "Preview Discord Markdown live: bold, italics, underline, spoilers, headings, subtext, lists, quotes, code blocks, masked links and timestamps, with a cheat sheet.",
      hero: {
        eyebrow: "Free tool",
        title: "Discord text formatting preview",
        subtitle:
          "Write a message with Discord's Markdown and see how it renders, before you post it or put it in a bot. The cheat sheet inserts any syntax in one click.",
      },
      sections: [
        {
          id: "syntax",
          heading: "Discord's formatting at a glance",
          blocks: [
            {
              type: "p",
              text: "Discord reads a small Markdown: `**bold**`, `*italic*` or `_italic_`, `__underline__`, `~~strikethrough~~`, `||spoiler||` and `` `code` `` inside a line; headings with `#`, `##` and `###`, small print with `-#`, lists with `-` or `1.`, quotes with `>` (or `>>>` to the end of the message) and code blocks between three backticks.",
            },
            {
              type: "p",
              text: "Styles combine: `***bold italic***`, `__*underlined italic*__`. A backslash shows a symbol as written: `\\*not italic\\*`.",
            },
          ],
        },
        {
          id: "bots",
          heading: "Formatting in a bot's messages",
          blocks: [
            {
              type: "p",
              text: "Bots use the same syntax. Masked links, `[label](https://example.com)`, work in messages and embed descriptions. Mentions such as `<@id>` and `<#id>` show as names; who gets pinged depends on the message's `allowed_mentions`.",
            },
            {
              type: "callout",
              tone: "tip",
              title: "In Disblock",
              text: "Every text field of a **reply** or **send message** block takes this syntax, and its preview draws it the same way. Placeholders such as `{user}` are filled in when the message is sent: see [messages and placeholders](messages-and-placeholders).",
            },
          ],
        },
      ],
      faq: [
        {
          question: "Do headings and subtext work everywhere?",
          answer:
            "In messages, yes, from members and bots. In embeds, use them in the description and field values; footers and author names stay plain text.",
        },
        {
          question: "Why does my underscore not make italics?",
          answer:
            "Discord leaves underscores inside words alone, so snake_case_names stay readable. Put spaces or punctuation around _the text_ to make it italic.",
        },
        {
          question: "Does the preview send anything?",
          answer:
            "No. It runs in your browser; custom emojis load their images from Discord's servers, nothing else leaves the page.",
        },
      ],
    },
  },
  ui: {
    "discord-embed-builder": {
      editorHeading: "Embed",
      previewHeading: "Preview",
      botName: "Your bot",
      reset: "Start over",
      content: "Message text",
      contentHint: "Shown above the embed. Optional.",
      embed: "Embed",
      author: "Author",
      authorName: "Author name",
      authorUrl: "Author link",
      authorIconUrl: "Author icon URL",
      title: "Title",
      titleUrl: "Title link",
      description: "Description",
      color: "Colour",
      colorSwatch: (hex) => `Use colour ${hex}`,
      timestamp: "Show the time it is sent in the footer",
      images: "Images",
      thumbnailUrl: "Thumbnail URL",
      imageUrl: "Image URL",
      footer: "Footer",
      footerText: "Footer text",
      footerIconUrl: "Footer icon URL",
      fields: "Fields",
      addField: "Add a field",
      fieldName: "Name",
      fieldValue: "Value",
      fieldInline: "Inline",
      removeField: (index) => `Remove field ${index}`,
      buttons: "Buttons",
      addButton: "Add a button",
      buttonLabel: "Label",
      buttonStyle: "Style",
      buttonId: "Custom ID",
      removeButton: (index) => `Remove button ${index}`,
      buttonStyles: {
        primary: "Blurple",
        secondary: "Grey",
        success: "Green",
        danger: "Red",
      },
      characters: (used, limit) => `${used.toLocaleString("en")} / ${limit.toLocaleString("en")}`,
      totalCharacters: (used, limit) =>
        `${used.toLocaleString("en")} of ${limit.toLocaleString("en")} characters across the embed`,
      overLimit: "Over Discord's limit: Discord would refuse this message.",
      jsonHeading: "JSON",
      jsonHint: "The body of a Create Message call, for a bot or a webhook.",
      copyJson: "Copy JSON",
      downloadJson: "Download",
      importHeading: "Import JSON",
      importLabel: "Paste a message or an embed as JSON",
      importButton: "Import",
      imported: "Imported. The builder keeps the first embed and its action buttons.",
      importErrors: {
        invalid_json: "This is not valid JSON.",
        not_a_message: "This JSON is neither a message nor an embed.",
      },
      openHeading: "Use it in a bot",
      openText:
        "Sign in with Discord, pick one of your bots, and the message lands in its editor as a block.",
      openButton: "Open in Disblock",
      sample: {
        content: "",
        title: "Welcome to the server!",
        description:
          "Hi {user}, glad you are here.\nRead the rules, then pick your roles in #roles.",
        authorName: "Server team",
        footerText: "Have fun",
        fields: [
          { name: "Rules", value: "Be kind, no spam.", inline: true },
          { name: "Help", value: "Ask in #support.", inline: true },
        ],
        buttons: [{ label: "Get roles", style: "primary", id: "get_roles" }],
      },
    },
    "discord-permissions-calculator": {
      bitfieldLabel: "Permissions integer",
      bitfieldHint: "Type or paste a number to see what it grants.",
      invalidBitfield: "A permissions integer is a whole number, with digits only.",
      unknownBits: (bits) => `Unknown bits ${bits}: they match no Discord permission.`,
      selected: (count) => `${count} permission${count === 1 ? "" : "s"} selected`,
      selectAll: "Select all",
      clear: "Clear",
      presetsLabel: "Start from",
      presets: {
        disblock: "Disblock default",
        moderation: "Moderation bot",
        readOnly: "Read only",
        administrator: "Administrator",
      },
      groups: {
        general: "General server",
        membership: "Membership",
        text: "Text channels",
        voice: "Voice channels",
        events: "Events",
        advanced: "Advanced",
      },
      administratorWarning:
        "Administrator grants every permission and bypasses channel overrides. Avoid it for bots.",
      inviteHeading: "Invite link",
      clientIdLabel: "Application ID",
      clientIdHint: "From the Developer Portal, General Information.",
      invalidClientId: "An application ID is 17 to 20 digits.",
      guildIdLabel: "Server ID (optional)",
      guildIdHint: "Preselects the server on Discord's page.",
      scopesLabel: "Scopes",
      scopes: { bot: "bot: add the bot user", commands: "applications.commands: slash commands" },
      inviteLink: "Invite link",
      openInvite: "Open on Discord",
      copyLink: "Copy link",
    },
    "discord-timestamp-generator": {
      dateLabel: "Date",
      timeLabel: "Time",
      now: "Now",
      timeZone: (zone) => `In your time zone: ${zone}`,
      unixLabel: "Unix time (seconds)",
      invalidUnix: "A Unix time is a whole number of seconds.",
      tableCaption: "Discord timestamp codes for the chosen moment",
      styleColumn: "Style",
      codeColumn: "Code",
      previewColumn: "What members see",
      styles: {
        t: "Short time",
        T: "Long time",
        d: "Short date",
        D: "Long date",
        f: "Short date and time",
        F: "Long date and time",
        R: "Relative",
      },
      copyCode: (style) => `Copy the ${style} code`,
    },
    "discord-text-formatting": {
      inputLabel: "Message",
      inputHint: "Discord Markdown. Mentions and timestamps use Discord's codes.",
      previewHeading: "Preview",
      botName: "You",
      reset: "Back to the example",
      sample:
        "# Weekly event\n**Game night** starts <t:1767294000:R>, on *Friday*.\n-# Bring snacks, not spoilers: ||the boss has two phases||\n\n## How to join\n1. Grab the __Events__ role\n2. Join the voice channel\n- Questions? Ask in <#123456789012345678>\n\n> Last week: 14 players\n`/rank` shows your points.",
      cheatSheetHeading: "Cheat sheet",
      syntaxColumn: "Type",
      resultColumn: "Result",
      insert: (name) => `Insert ${name}`,
      cheatSheet: [
        { name: "bold", syntax: "**bold**" },
        { name: "italic", syntax: "*italic*" },
        { name: "underline", syntax: "__underline__" },
        { name: "strikethrough", syntax: "~~strikethrough~~" },
        { name: "spoiler", syntax: "||spoiler||" },
        { name: "inline code", syntax: "`code`" },
        { name: "heading", syntax: "# Heading" },
        { name: "subtext", syntax: "-# small print" },
        { name: "list", syntax: "- item" },
        { name: "quote", syntax: "> quote" },
        { name: "masked link", syntax: "[Disblock](https://disblock.org)" },
        { name: "timestamp", syntax: "<t:1767225600:R>" },
      ],
      length: (used, limit) =>
        `${used.toLocaleString("en")} / ${limit.toLocaleString("en")} characters`,
    },
  },
};
