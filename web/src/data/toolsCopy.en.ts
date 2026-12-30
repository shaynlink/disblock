/** The free Discord tools in English: a chunk of its own, loaded by the English tool pages only. */
import { message } from "../i18n/catalog.ts";
import type { ToolsCopy } from "./toolsData.ts";

export const TOOLS_EN: ToolsCopy = {
  index: {
    seo: {
      title: "Free Discord tools: embeds, permissions | Disblock",
      description:
        "Free Discord tools in your browser: embed, component and slash command builders, permissions calculator, snowflake decoder, colours and timestamps.",
    },
    hero: {
      eyebrow: "Free Discord tools",
      title: "Small tools for Discord, free and in your browser",
      subtitle:
        "Build an embed, work out a bot's permissions, write a timestamp everyone reads in their own time zone, check how a message will look. No sign-in, nothing sent anywhere.",
    },
    open: message.en("Open the {name}", "name"),
  },
  common: {
    breadcrumb: "Tools",
    browserOnly: "Runs entirely in your browser: nothing you type is sent to Disblock or Discord.",
    toolLabel: message.en("{name}", "name"),
    faqHeading: "Questions",
    relatedHeading: "Go further",
    relatedTools: "Other free tools",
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
      seoTitle: "Discord Embed Builder — Live preview and JSON | Disblock",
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
            'On the Free plan, Disblock adds a small "Made with Disblock" mention as the footer of a message\'s last embed when it has none. Nano, Starter, Pro, Ultra and Max remove it.',
        },
      ],
    },
    "discord-permissions-calculator": {
      name: "Permissions calculator",
      summary:
        "Tick Discord permissions to get their integer, decode an integer, and build a bot invite link.",
      seoTitle: "Discord Permissions Calculator & Bot Invite | Disblock",
      seoDescription:
        "Calculate a Discord permissions integer from checkboxes, decode any permissions number, and generate a bot invite link with the right scopes.",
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
        "Preview Discord Markdown live: bold, italics, underline, spoilers, headings, lists, quotes, code blocks, links and timestamps, with a cheat sheet.",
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
          id: "quotes-and-code",
          heading: "Quote blocks and code blocks",
          blocks: [
            {
              type: "p",
              text: "To quote one line, start it with `>` and a space. To quote everything down to the end of the message, write `>>>` and a space once. Without the space, Discord shows the symbol as text.",
            },
            {
              type: "p",
              text: "For a code block, put three backticks on a line, your text below, and three backticks to close. A language name right after the first three, such as `js`, `python` or `json`, colours the code on Discord. Nothing inside a code block is formatted, so it also shows Markdown as you typed it.",
            },
          ],
        },
        {
          id: "unsupported",
          heading: "What Discord's Markdown leaves out",
          blocks: [
            {
              type: "p",
              text: "Discord keeps part of the Markdown used on GitHub or in a README. When you paste a text written elsewhere, change these first:",
            },
            {
              type: "table",
              head: ["Markdown", "On Discord", "Instead"],
              rows: [
                [
                  "Tables",
                  "Shown as typed, with their bars",
                  "A code block, which keeps columns aligned",
                ],
                [
                  "`![alt](https://example.com/a.png)`",
                  "No image in the text",
                  "Attach the image, or set it in an embed",
                ],
                ["`---`", "Three hyphens, no line", "A heading or an empty line"],
                ["`####` and beyond", "Shown as typed", "`###`, the smallest heading, or bold"],
              ],
            },
            {
              type: "p",
              text: "For a layout with columns, a colour bar or an image, build a card in the [embed builder](tools/discord-embed-builder). For dates each member reads in their own time zone, use the [timestamp generator](tools/discord-timestamp-generator).",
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
    "discord-components-builder": {
      name: "Components builder",
      summary:
        "Build Discord button rows, string select menus and user/role/channel menus with live preview, validation and JSON.",
      seoTitle: "Discord Components Builder — Buttons, Menus | Disblock",
      seoDescription:
        "Build Discord buttons and select menus with a live preview. Check Discord's limits, export the JSON or open the result in Disblock.",
      hero: {
        eyebrow: "Free tool",
        title: "Discord components builder",
        subtitle:
          "Assemble up to five action rows of buttons and select menus, check every Discord limit and duplicate ID, export the components JSON, or open them in Disblock.",
      },
      sections: [
        {
          id: "action-rows",
          heading: "How Discord action rows work",
          blocks: [
            {
              type: "p",
              text: "Discord arranges interactive message components inside up to **5 action rows** per message. One row holds either up to **5 buttons** or **1 select menu** (string, user, role, mentionable or channel).",
            },
            {
              type: "table",
              head: ["Part", "Limit"],
              rows: [
                ["Action rows per message", "5"],
                ["Buttons per row", "5"],
                ["Button label", "80 characters"],
                ["Link button URL", "512 characters (`http://` or `https://`)"],
                ["Custom ID", "100 characters, unique in the message"],
                ["Select menu placeholder", "150 characters"],
                ["Select menu options", "1 to 25 (label, value, description max 100 chars)"],
              ],
            },
          ],
        },
        {
          id: "use-components",
          heading: "Use the components JSON",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "For a bot",
                  text: "Pass the exported array as the `components` field of a Discord message or interaction reply.",
                },
                {
                  title: "Import existing rows",
                  text: "Paste a `components` array or a full message JSON to edit and validate it against Discord's rules.",
                },
                {
                  title: "In Disblock",
                  text: "**Open in Disblock** inserts a **reply with embed** block carrying all your rows, then pair each button or menu ID with its [component trigger](triggers#components).",
                },
              ],
            },
          ],
        },
      ],
      faq: [
        {
          question: "Can a link button have a custom_id?",
          answer:
            "No. Discord rejects a link button (`style: 5`) that sets `custom_id`, and rejects an interactive button (`style: 1–4`) that sets `url`.",
        },
        {
          question: "Why must every custom_id be unique?",
          answer:
            "Discord requires every interactive component in the same message to have its own `custom_id`, so interactions identify which button or select menu was used.",
        },
        {
          question: "Can a channel webhook send buttons or select menus?",
          answer:
            "An application-owned webhook can attach link buttons, while interactive buttons and select menus require a bot endpoint to answer clicks.",
        },
      ],
    },
    "discord-snowflake-decoder": {
      name: "Snowflake decoder",
      summary:
        "Turn any Discord ID, mention or message link into its exact creation date, worker, process and increment, or convert a date to an ID.",
      seoTitle: "Discord Snowflake Decoder — ID to Date | Disblock",
      seoDescription:
        "Decode a Discord snowflake ID, mention or message link to its UTC and local creation date, worker, process and increment, or convert any date into a snowflake.",
      hero: {
        eyebrow: "Free tool",
        title: "Discord snowflake decoder",
        subtitle:
          "Paste a Discord user, channel, role, server or message ID — or a mention or full message link — to read when it was created and generate a Discord timestamp or search boundary ID.",
      },
      sections: [
        {
          id: "how-snowflakes-work",
          heading: "What is inside a Discord snowflake",
          blocks: [
            {
              type: "p",
              text: "Every Discord object ID is a 64-bit integer called a **snowflake**. Its upper 42 bits store the milliseconds elapsed since Discord's epoch (`2015-01-01T00:00:00.000Z`, `1420070400000` ms), followed by the internal worker ID, process ID and per-millisecond increment.",
            },
            {
              type: "table",
              head: ["Bits", "Meaning"],
              rows: [
                [
                  "63..22 (42 bits)",
                  "Milliseconds since Discord's epoch (`(id >> 22) + 1420070400000`)",
                ],
                ["21..17 (5 bits)", "Internal worker ID (`(id & 0x3E0000) >> 17`)"],
                ["16..12 (5 bits)", "Internal process ID (`(id & 0x1F000) >> 12`)"],
                [
                  "11..0 (12 bits)",
                  "Increment for IDs created in the same millisecond (`id & 0xFFF`)",
                ],
              ],
            },
          ],
        },
        {
          id: "date-to-id",
          heading: "Convert a date to a snowflake",
          blocks: [
            {
              type: "p",
              text: "Discord's message and audit-log endpoints paginate with `before`, `after` and `around` snowflake IDs. Converting a date sets the lower 22 bits to zero, giving the smallest ID that could exist at or after that millisecond.",
            },
          ],
        },
      ],
      faq: [
        {
          question: "Does a Discord ID reveal a user's personal information?",
          answer:
            "No. A snowflake only records when the account, server, channel or message was created, plus internal Discord shard counters.",
        },
        {
          question: "Can I paste a Discord message link directly?",
          answer:
            "Yes. The decoder extracts the server, channel and message IDs from `discord.com/channels/...` links, as well as `<@...>`, `<@&...>` and `<#...>` mentions.",
        },
        {
          question: "Why does the reverse converter refuse dates before 2015?",
          answer:
            "Discord's snowflake epoch starts on 1 January 2015 at 00:00:00 UTC (`1420070400000`). Earlier timestamps cannot be represented as Discord snowflakes.",
        },
      ],
    },
    "discord-color-picker": {
      name: "Colour picker",
      summary:
        "Convert colours between hex, Discord integer, RGB and HSL, browse role and brand palettes, check contrast and open in the embed builder.",
      seoTitle: "Discord Color Picker — Embed & Role Colors | Disblock",
      seoDescription:
        "Pick Discord embed and role colours: convert hex, decimal, RGB and HSL, check the contrast on dark and light themes, browse the 20 role colours.",
      hero: {
        eyebrow: "Free tool",
        title: "Discord colour picker",
        subtitle:
          "Convert any colour between `#RRGGBB` hex, Discord's 24-bit decimal integer, RGB and HSL. Preview it as an embed bar and a role name on Discord's dark and light themes.",
      },
      sections: [
        {
          id: "integers-and-roles",
          heading: "How Discord stores colours",
          blocks: [
            {
              type: "p",
              text: "Discord's API expects a 24-bit integer between `0` and `16777215` (`0xFFFFFF`) instead of a `#RRGGBB` string. For example, Discord Blurple `#5865F2` is `5793266`.",
            },
            {
              type: "callout",
              tone: "note",
              title: "0 means default colour for roles",
              text: "On an embed, `0` draws a black bar (`#000000`). On a Discord **role**, `0` means no colour is set and the member's name uses the theme's default text colour.",
            },
          ],
        },
        {
          id: "contrast",
          heading: "Role readability in dark and light themes",
          blocks: [
            {
              type: "p",
              text: "Members view your server in either Discord's dark theme (`#313338`) or light theme (`#FFFFFF`). Checking WCAG contrast against both backgrounds helps keep role names legible for everyone.",
            },
          ],
        },
      ],
      faq: [
        {
          question: "How do I use the picked colour in an embed?",
          answer:
            'Copy the integer value for Discord\'s API JSON (`"color": 5793266`), or click **Use in the embed builder** to open the embed builder with that colour preselected.',
        },
        {
          question: "Are the 20 role swatches Discord's own palette?",
          answer:
            "Yes. They match the two rows of ten preset colours in Discord's Server Settings role editor.",
        },
        {
          question: "What contrast ratio should a role name aim for?",
          answer:
            "WCAG AA recommends at least 4.5:1 for normal text. Very dark or very bright role colours often fail on one of Discord's two themes.",
        },
      ],
    },
    "discord-slash-command-builder": {
      name: "Slash command builder",
      summary:
        "Build and validate a CHAT_INPUT slash command with options, choices, subcommands and permissions, export PUT JSON and curl, or open in Disblock.",
      seoTitle: "Discord Slash Command Builder & JSON Validator | Disblock",
      seoDescription:
        "Build Discord slash commands and check them against every limit: options, choices, subcommands. Export the JSON and curl, or open them in Disblock.",
      hero: {
        eyebrow: "Free tool",
        title: "Discord slash command builder",
        subtitle:
          "Configure a `CHAT_INPUT` command, options, choices, bounds, subcommands and default member permissions. Validate pasted JSON with exact JSON paths, copy the `PUT` payload or open it in Disblock.",
      },
      sections: [
        {
          id: "command-limits",
          heading: "Discord slash command rules checked here",
          blocks: [
            {
              type: "table",
              head: ["Rule", "Discord limit"],
              rows: [
                ["Command & option names", "1–32 chars, lowercase `a–z`, `0–9`, `-` or `_`"],
                ["Descriptions & choice names", "1–100 characters"],
                ["String choice values", "1–100 characters"],
                ["Options, choices, subcommands or groups", "At most 25 per level"],
                [
                  "Combined command text",
                  "At most 4,000 characters across names, descriptions and string choices",
                ],
                [
                  "Ordering & exclusivity",
                  "Required options first; choices and autocomplete are mutually exclusive",
                ],
                ["Nesting", "Subcommand groups nest at most 1 level deep"],
              ],
            },
          ],
        },
        {
          id: "deploy-command",
          heading: "Register or import the command",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "Validate in real time",
                  text: "Every error lists its JSON path (such as `options[1].choices[0].value` or `$` for the 4,000-character budget) so you can fix it before calling Discord.",
                },
                {
                  title: "Register with PUT",
                  text: "Copy the JSON array or the `curl` command for `PUT /applications/{id}/commands` to overwrite your bot's global commands.",
                },
                {
                  title: "In Disblock",
                  text: "**Open in Disblock** imports the command as a `slash_command` or `slash_subcommand` trigger with matching option blocks. Any Discord-only fields that the block editor does not store are listed clearly first.",
                },
              ],
            },
          ],
        },
      ],
      faq: [
        {
          question: "Why is the exported JSON wrapped in an array?",
          answer:
            "Discord's bulk overwrite endpoint `PUT /applications/{id}/commands` expects a JSON array of command objects. The importer accepts both a single command object and an array.",
        },
        {
          question: "How does Discord count the 4,000-character limit?",
          answer:
            "Discord sums the length of `name` and `description` on the command, every option, subcommand and group, plus every choice `name` and string `value`.",
        },
        {
          question: "Can a command have both top-level options and subcommands?",
          answer:
            "No. Once a command defines subcommands or subcommand groups, all value options must live inside the subcommands.",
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
      colorSwatch: message.en("Use colour {hex}", "hex"),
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
      removeField: message.en("Remove field {index}", "index"),
      buttons: "Buttons",
      addButton: "Add a button",
      buttonLabel: "Label",
      buttonStyle: "Style",
      buttonId: "Custom ID",
      removeButton: message.en("Remove button {index}", "index"),
      buttonStyles: {
        primary: "Blurple",
        secondary: "Grey",
        success: "Green",
        danger: "Red",
      },
      characters: message.en("{used, number} / {limit, number}", "used", "limit"),
      totalCharacters: message.en(
        "{used, number} of {limit, number} characters across the embed",
        "used",
        "limit",
      ),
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
      unknownBits: message.en("Unknown bits {bits}: they match no Discord permission.", "bits"),
      selected: message.en(
        "{count, plural, one {# permission selected} other {# permissions selected}}",
        "count",
      ),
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
      timeZone: message.en("In your time zone: {zone}", "zone"),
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
      copyCode: message.en("Copy the {style} code", "style"),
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
      insert: message.en("Insert {name}", "name"),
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
      length: message.en("{used, number} / {limit, number} characters", "used", "limit"),
    },
    "discord-components-builder": {
      editorHeading: "Action rows",
      previewHeading: "Preview",
      botName: "Your bot",
      reset: "Start over",
      contentLabel: "Message text (optional for JSON, used when opening in Disblock)",
      contentHint: "Discord messages need text or an embed alongside components.",
      rowsCount: message.en("{used} / {limit} rows", "used", "limit"),
      addButtonRow: "Add button row",
      addSelectRow: "Add select menu",
      addEntitySelectRow: "Add user / role / channel menu",
      rowTitle: message.en("Row {index}", "index"),
      buttonsRowLabel: "Buttons",
      selectRowLabel: "String select menu",
      entitySelectRowLabel: "Entity select menu",
      removeRow: message.en("Remove row {index}", "index"),
      addButton: "Add button",
      removeButton: message.en("Remove button {index}", "index"),
      buttonKindLabel: "Kind",
      buttonKinds: { action: "Interactive", link: "Link (URL)" },
      buttonLabel: "Label",
      buttonStyle: "Style",
      buttonStyles: {
        primary: "Blurple",
        secondary: "Grey",
        success: "Green",
        danger: "Red",
      },
      buttonId: "Custom ID",
      buttonUrl: "URL",
      buttonEmoji: "Emoji (optional)",
      disabledLabel: "Disabled",
      menuId: "Custom ID",
      placeholderLabel: "Placeholder",
      minValuesLabel: "Min values",
      maxValuesLabel: "Max values",
      optionsLabel: "Options",
      addOption: "Add option",
      removeOption: message.en("Remove option {index}", "index"),
      optionLabel: "Label",
      optionValue: "Value",
      optionDescription: "Description",
      optionEmoji: "Emoji",
      optionDefault: "Default",
      entityKindLabel: "Picker type",
      entityKinds: {
        user: "Users",
        role: "Roles",
        mentionable: "Users & roles",
        channel: "Channels",
      },
      channelTypesLabel: "Channel types (optional)",
      channelTypes: {
        text: "Text",
        voice: "Voice",
        announcement: "Announcement",
        forum: "Forum",
        stage: "Stage",
        category: "Category",
        media: "Media",
      },
      validationHeading: "Validation",
      validationOk: "Valid: all Discord limits and unique custom IDs pass.",
      errors: {
        too_many_rows: message.en("At most {limit} action rows per message.", "limit"),
        empty_row: message.en("An action row cannot be empty."),
        too_many_buttons: message.en("A button row can hold at most {limit} buttons.", "limit"),
        empty_button: message.en("A button needs a label or an emoji."),
        button_label_too_long: message.en("Button label exceeds {limit} characters.", "limit"),
        missing_custom_id: message.en("Interactive components require a custom_id."),
        custom_id_too_long: message.en("custom_id exceeds {limit} characters.", "limit"),
        duplicate_custom_id: message.en('custom_id "{id}" is already used in this message.', "id"),
        action_button_has_url: message.en("Interactive buttons cannot have a URL."),
        link_button_has_custom_id: message.en("Link buttons cannot have a custom_id."),
        invalid_button_url: message.en("Link button URL must start with http:// or https://."),
        button_url_too_long: message.en("Link button URL exceeds {limit} characters.", "limit"),
        select_placeholder_too_long: message.en("Placeholder exceeds {limit} characters.", "limit"),
        missing_select_options: message.en("String select menus need at least 1 option."),
        too_many_select_options: message.en(
          "A select menu can have at most {limit} options.",
          "limit",
        ),
        select_min_invalid: message.en("min_values must be between 0 and {limit}.", "limit"),
        select_max_invalid: message.en("max_values must be between 1 and {limit}.", "limit"),
        select_min_exceeds_max: message.en("min_values cannot exceed max_values."),
        select_max_exceeds_options: message.en(
          "max_values cannot exceed the number of options ({count}).",
          "count",
        ),
        option_label_missing: message.en("Option label is required."),
        option_label_too_long: message.en("Option label exceeds {limit} characters.", "limit"),
        option_value_missing: message.en("Option value is required."),
        option_value_too_long: message.en("Option value exceeds {limit} characters.", "limit"),
        duplicate_option_value: message.en(
          'Option value "{val}" is duplicated in this menu.',
          "val",
        ),
        option_description_too_long: message.en(
          "Option description exceeds {limit} characters.",
          "limit",
        ),
        too_many_default_options: message.en(
          "At most {max} option(s) can be selected by default (max_values).",
          "max",
        ),
        channel_types_not_allowed: message.en(
          "channel_types only applies to channel select menus.",
        ),
        mixed_row_components: message.en("A select menu must sit alone in its own action row."),
        unsupported_component: message.en("Unsupported or missing component type/style in JSON."),
      },
      jsonHeading: "Discord JSON",
      jsonHint: "The `components` array for Discord's Create Message or interaction reply API.",
      copyJson: "Copy JSON",
      downloadJson: "Download .json",
      importHeading: "Import JSON",
      importLabel: "Paste a components array, action row, or message JSON",
      importButton: "Import",
      imported: "Imported into the builder.",
      importErrors: {
        invalid_json: "This is not valid JSON.",
        not_components: "Expected a components array, action row, or message object.",
      },
      openHeading: "Use it in a bot",
      openText:
        "Adds a reply block with all of these buttons and menus to one of your bots in Disblock.",
      openButton: "Open in Disblock",
      adjustmentsNote: "Adjusted for the block editor:",
      adjustments: {
        min_values_zero: "min_values = 0 becomes 1 in the block editor.",
        multiple_channel_types:
          "Channel select menus in the block editor keep the first channel type filter.",
      },
      sampleContent: "Need help? Pick an action below.",
      sampleRows: [
        {
          type: "buttons",
          buttons: [
            {
              type: "action",
              id: "ticket_open",
              label: "Open ticket",
              style: "primary",
              emoji: "🎫",
              disabled: false,
            },
            {
              type: "link",
              url: "https://disblock.org/docs",
              label: "Read docs",
              disabled: false,
            },
          ],
        },
        {
          type: "select_menu",
          id: "ticket_topic",
          placeholder: "Choose a topic…",
          min_values: 1,
          max_values: 1,
          disabled: false,
          options: [
            {
              label: "General support",
              value: "support",
              description: "Ask the staff a question",
              default: false,
            },
            {
              label: "Bug report",
              value: "bug",
              description: "Report an issue on the server",
              default: false,
            },
          ],
        },
      ],
    },
    "discord-snowflake-decoder": {
      decodeHeading: "Decode a Discord ID, mention or link",
      inputLabel: "Snowflake ID, mention, or message link",
      inputHint: "Accepts a numeric ID, `<@id>`, `<@&id>`, `<#id>`, or `discord.com/channels/...`.",
      loadExample: "Load Discord example",
      clear: "Clear",
      emptyState: "Paste a Discord ID, mention, or message link above to inspect its timestamp.",
      invalidInput: "No valid Discord snowflake found in this input.",
      kinds: {
        id: "Snowflake ID",
        user: "User mention",
        role: "Role mention",
        channel: "Channel",
        emoji: "Custom emoji",
        command: "Slash command",
        guild: "Server",
        message: "Message",
      },
      localDateLabel: "Your local time",
      utcDateLabel: "UTC time",
      ageLabel: "Age",
      timestampCodeLabel: "Discord timestamp",
      workerLabel: "Worker ID",
      processLabel: "Process ID",
      incrementLabel: "Increment",
      timeZone: message.en("Time zone: {zone}", "zone"),
      reverseHeading: "Date to snowflake ID",
      reverseHint:
        "Builds the smallest Discord snowflake created at or after a moment, useful for `before` and `after` API pagination.",
      dateLabel: "Date",
      timeLabel: "Time",
      now: "Now",
      reverseResultLabel: "Smallest snowflake at or after this moment",
      beforeEpochError: "Pick a moment on or after 1 January 2015 (Discord's epoch).",
      sampleInput: "175928847299117063",
    },
    "discord-color-picker": {
      pickerHeading: "Pick and convert",
      colorInputLabel: "Colour picker",
      hexLabel: "Hex (#RRGGBB)",
      intLabel: "Discord integer (0–16777215)",
      rgbLabel: "RGB",
      hslLabel: "HSL",
      invalidHex: "Enter a 6-digit hex colour such as #5865F2.",
      invalidInt: "Enter an integer between 0 and 16777215.",
      invalidRgb: "Enter three 0–255 channels, e.g. 88, 101, 242.",
      invalidHsl: "Enter hue (0–360), saturation (0–100%), lightness (0–100%).",
      roleZeroNote:
        'In Discord\'s API, 0 means black on embeds and "no colour" (default) on roles.',
      brandHeading: "Discord brand colours",
      roleHeading: "Discord's 20 role colours",
      swatchLabel: message.en("{name} ({hex}, {int})", "name", "hex", "int"),
      swatchNames: {
        blurple: "Blurple",
        green: "Green",
        yellow: "Yellow",
        fuchsia: "Fuchsia",
        red: "Red",
        white: "White",
        dark: "Not Quite Black",
        teal: "Teal",
        blue: "Blue",
        purple: "Purple",
        magenta: "Magenta",
        orange: "Orange",
        grey: "Light Grey",
        slate: "Slate",
        darkTeal: "Dark Teal",
        darkGreen: "Dark Green",
        darkBlue: "Dark Blue",
        darkPurple: "Dark Purple",
        darkMagenta: "Dark Magenta",
        darkYellow: "Dark Gold",
        darkOrange: "Dark Orange",
        darkRed: "Dark Red",
        darkGrey: "Dark Grey",
        darkSlate: "Dark Slate",
      },
      previewHeading: "Theme preview & contrast",
      darkThemeLabel: "Discord dark theme (#313338)",
      lightThemeLabel: "Discord light theme (#FFFFFF)",
      roleNameLabel: "Role name sample",
      roleSampleName: "@Moderator",
      embedSampleAuthor: "Your bot",
      embedSampleTitle: "Server announcement",
      embedSampleBody: "Preview of the embed colour bar and role contrast.",
      contrastLabel: message.en("Contrast: {ratio}:1", "ratio"),
      contrastPass: "AA pass (≥ 4.5:1)",
      contrastLargeOnly: "Large text only (≥ 3:1)",
      contrastFail: "Low contrast (< 3:1)",
      useInEmbedBuilder: "Use in the embed builder",
    },
    "discord-slash-command-builder": {
      editorHeading: "Command",
      reset: "Start over",
      nameLabel: "Command name",
      nameHint: "1–32 chars, lowercase a–z, 0–9, - or _.",
      descriptionLabel: "Description",
      permissionsLabel: "Default member permissions",
      permissions: {
        everyone: "Everyone",
        manage_messages: "Manage Messages",
        kick_members: "Kick Members",
        ban_members: "Ban Members",
        moderate_members: "Moderate Members (Timeout)",
        manage_channels: "Manage Channels",
        manage_roles: "Manage Roles",
        manage_guild: "Manage Server",
        administrator: "Administrator",
      },
      contextsLabel: "Interaction contexts (optional)",
      contexts: {
        guild: "Servers (0)",
        botDm: "Bot DMs (1)",
        privateChannel: "Private channels (2)",
      },
      nsfwLabel: "Age-restricted (NSFW)",
      optionsHeading: "Options & subcommands",
      optionsCount: message.en("{used} / {limit} items", "used", "limit"),
      totalChars: message.en("{used, number} / {limit, number} total characters", "used", "limit"),
      addOption: "Add option",
      addSubcommand: "Add subcommand",
      addGroup: "Add group",
      removeNode: message.en("Remove item {index}", "index"),
      optionNameLabel: "Name",
      optionTypeLabel: "Type",
      optionTypes: {
        subcommand: "Subcommand (1)",
        subcommand_group: "Subcommand group (2)",
        string: "Text / String (3)",
        integer: "Integer (4)",
        boolean: "Boolean (5)",
        user: "User (6)",
        channel: "Channel (7)",
        role: "Role (8)",
        mentionable: "Mentionable (9)",
        number: "Number / Decimal (10)",
        attachment: "Attachment (11)",
      },
      optionDescriptionLabel: "Description",
      requiredLabel: "Required",
      autocompleteLabel: "Autocomplete",
      minValueLabel: "Min value",
      maxValueLabel: "Max value",
      minLengthLabel: "Min length",
      maxLengthLabel: "Max length",
      channelTypesLabel: "Channel types",
      channelTypeNames: {
        0: "Text (0)",
        2: "Voice (2)",
        4: "Category (4)",
        5: "Announcement (5)",
        10: "Announcement Thread (10)",
        11: "Public Thread (11)",
        12: "Private Thread (12)",
        13: "Stage (13)",
        15: "Forum (15)",
        16: "Media (16)",
      },
      choicesLabel: "Choices",
      addChoice: "Add choice",
      removeChoice: message.en("Remove choice {index}", "index"),
      choiceNameLabel: "Choice name",
      choiceValueLabel: "Choice value",
      subcommandsLabel: "Subcommands",
      validationHeading: "Validation",
      validationOk: "Valid: passes every Discord CHAT_INPUT rule.",
      errors: {
        invalid_command_type: message.en(
          "Command type must be 1 (CHAT_INPUT), got {type}.",
          "type",
        ),
        invalid_name: message.en("Name must be 1–32 lowercase letters, digits, '-' or '_'."),
        invalid_description: message.en("Description must be 1–100 non-empty characters."),
        invalid_permissions: message.en(
          "default_member_permissions must be a numeric bitfield string.",
        ),
        invalid_contexts: message.en("contexts must contain unique values from 0, 1, or 2."),
        too_many_options: message.en(
          "At most {limit} options or subcommands allowed here.",
          "limit",
        ),
        mixed_subcommands: message.en(
          "Cannot mix subcommands/groups with value options at top level.",
        ),
        duplicate_option: message.en('Option or subcommand "{name}" is duplicated.', "name"),
        required_after_optional: message.en(
          'Required option "{name}" must come before optional ones.',
          "name",
        ),
        nested_group: message.en("Subcommand groups can only be nested 1 level deep."),
        subcommand_in_subcommand: message.en(
          "A subcommand cannot contain another subcommand or group.",
        ),
        option_in_group: message.en("A subcommand group can only contain subcommands."),
        empty_group: message.en("A subcommand group needs at least 1 subcommand."),
        unknown_option_type: message.en('Unknown option type "{type}".', "type"),
        choices_unsupported: message.en(
          "Choices and autocomplete are only supported on string, integer, and number options.",
        ),
        choices_autocomplete_conflict: message.en(
          "An option cannot use both fixed choices and autocomplete.",
        ),
        too_many_choices: message.en("At most {limit} choices allowed per option.", "limit"),
        invalid_choice_name: message.en(
          "Choice name must be 1–{limit} non-empty characters.",
          "limit",
        ),
        invalid_choice_value: message.en(
          "{limit, select, none {Choice value is empty or does not match the option type.} other {Choice value must be 1–{limit} characters.}}",
          "limit",
        ),
        bounds_unsupported: message.en("Min/max bounds do not apply to this option type."),
        invalid_bound: message.en("Invalid min/max bound or out of Discord's allowed range."),
        min_exceeds_max: message.en("Minimum cannot be greater than maximum."),
        channel_types_unsupported: message.en("channel_types only applies to channel options."),
        invalid_channel_type: message.en("channel_types must contain valid channel type integers."),
        command_too_long: message.en(
          "Total characters across names, descriptions and choices exceed {limit}.",
          "limit",
        ),
      },
      jsonHeading: "PUT /applications/{id}/commands JSON",
      jsonHint: "Array payload for Discord's bulk overwrite commands endpoint.",
      copyJson: "Copy JSON",
      downloadJson: "Download .json",
      curlHeading: "cURL example",
      applicationIdLabel: "Application ID (optional)",
      copyCurl: "Copy cURL",
      importHeading: "Validate or import JSON",
      importLabel: "Paste a command JSON object or PUT array",
      importButton: "Validate & load",
      imported: "Loaded JSON into the builder.",
      importErrors: {
        invalid_json: "This is not valid JSON.",
        not_a_command: "Expected a command object or non-empty command array.",
      },
      openHeading: "Use it in a bot",
      openText:
        "Creates a slash command trigger (or one subcommand trigger per subcommand) in your bot's editor.",
      openButton: "Open in Disblock",
      droppedFieldsHeading: "Not stored in Disblock's block editor:",
      droppedFields: {
        contexts: "contexts (interaction contexts)",
        nsfw: "nsfw flag",
        autocomplete: "autocomplete: true (in Disblock, a list or a trigger gives the suggestions)",
        default_member_permissions:
          "custom default_member_permissions (subcommands or multi-flag bitfields)",
        channel_types: "thread channel_types (10, 11, 12)",
        root_description: "top-level and group descriptions (generated automatically)",
      },
      sample: {
        name: "warn",
        description: "Warn a member and record the reason",
        default_member_permissions: "2",
        options: [
          {
            name: "member",
            description: "The member to warn",
            kind: "user",
            required: true,
          },
          {
            name: "reason",
            description: "Why the warning is issued",
            kind: "string",
            required: false,
            min_length: "3",
            max_length: "200",
            choices: [
              { name: "Spam or flooding", value: "spam" },
              { name: "Off-topic channel", value: "off_topic" },
            ],
          },
        ],
      },
    },
  },
};
