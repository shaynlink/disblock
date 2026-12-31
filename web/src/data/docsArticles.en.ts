/** The documentation's articles in English: a chunk of its own, loaded by the English help pages only. */
import type { DocArticles } from "./docsData.ts";

export const DOCS_EN: DocArticles = {
  "getting-started": {
    title: "Create and host your first bot",
    summary:
      "Create a Discord application, connect it to Disblock, build a first command and invite the bot to your server.",
    seoTitle: "Create your first Discord bot with Disblock — Docs",
    seoDescription:
      "Step by step: create a Discord application, connect its token to Disblock, build a slash command with blocks and invite the bot to your server.",
    sections: [
      {
        id: "before-you-start",
        heading: "Before you start",
        blocks: [
          {
            type: "p",
            text: "You need a Discord account and a server where you have the **Manage Server** permission, so you can invite the bot. Nothing else: Disblock runs in your browser and hosts the bot for you, around the clock.",
          },
          {
            type: "p",
            text: "A Discord bot is an **application** you own in the Discord Developer Portal. Disblock never creates it for you: you keep full ownership, and can take it elsewhere at any time.",
          },
        ],
      },
      {
        id: "connect",
        heading: "Create the application and connect it",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Sign in to Disblock with Discord",
                text: "Disblock only asks Discord for your identity. It never reads your messages or servers.",
              },
              {
                title: "Create an application",
                text: "Open the [Discord Developer Portal](https://discord.com/developers/applications), click **New Application** and give it the name your members will see.",
              },
              {
                title: "Copy the bot token",
                text: "In the application's **Bot** page, click **Reset Token**, confirm, and copy the token Discord shows once.",
              },
              {
                title: "Paste it in Disblock",
                text: "In **Bots**, click **New bot**, paste the token and click **Connect**. Disblock checks it with Discord, encrypts it and opens the bot's settings.",
              },
            ],
          },
          {
            type: "callout",
            tone: "warning",
            title: "Treat the token like a password",
            text: "Anyone holding it controls your bot. Never paste it in a channel or a screenshot. If it leaks, reset it in the Developer Portal and paste the new one in **Settings → Bot token**: your blocks and variables are kept.",
          },
        ],
      },
      {
        id: "first-command",
        heading: "Build a first command",
        blocks: [
          {
            type: "p",
            text: "Open the bot's **Blocks** page. Drag a [[trigger:when /… is used]] trigger from **Commands & clicks** onto the canvas, name the command, then snap a [[action:reply]] block into its `do` slot.",
          },
          {
            type: "blocks",
            caption: "A /hello command that greets whoever runs it.",
            blocks: [
              { kind: "trigger", label: "when /hello is used", detail: "Say hello" },
              { kind: "action", label: "reply", detail: "Hey {user}, welcome!", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "Prefer a head start? **Templates** loads a complete bot (welcome messages, levels, reaction roles, moderation, tickets…) that you can adapt. See [the block editor](block-editor#templates).",
          },
        ],
      },
      {
        id: "save",
        heading: "Save: your bot is live",
        blocks: [
          {
            type: "p",
            text: "Click **Save** or press `⌘/Ctrl + S`. In a few seconds Disblock:",
          },
          {
            type: "list",
            ordered: true,
            items: [
              "validates every block and points to the faulty one if something is missing;",
              "registers your slash commands with Discord;",
              "swaps the new program into the running bot, without disconnecting it.",
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Disblock owns the bot's slash commands",
            text: "From now on, the commands registered for this application are the ones in your blocks. Commands you created elsewhere for the same application are replaced on save.",
          },
          {
            type: "callout",
            tone: "tip",
            title: "With a test environment",
            text: "Once the bot has a test environment, saving goes live in test only: the editor shows **Saved and live in test**, and production keeps running its version until you promote test from the bot's **Environments** page. Restoring an older version from the history goes live the same way.",
          },
        ],
      },
      {
        id: "invite",
        heading: "Invite the bot to your server",
        blocks: [
          {
            type: "p",
            text: "In **Settings → Servers**, click **Add to a server**. The invite link already asks for the permissions your blocks need, and nothing more. Pick your server in Discord and authorize.",
          },
          {
            type: "p",
            text: "Type `/hello` in any channel: your bot answers. If a trigger listens to member or message events, enable its [privileged intents](discord-setup#privileged-intents) first.",
          },
        ],
      },
    ],
  },
  "block-editor": {
    title: "Tour of the block editor",
    summary:
      "Where everything is in the editor: the palette, the canvas, the side panel, templates, history and shortcuts.",
    seoTitle: "The Disblock block editor — Docs",
    seoDescription:
      "Learn the Disblock block editor: palette and search, stacking blocks, validation, templates, version history, drafts, import, export and shortcuts.",
    sections: [
      {
        id: "layout",
        heading: "The layout",
        blocks: [
          {
            type: "table",
            head: ["Area", "What it is for"],
            rows: [
              [
                "Palette (left)",
                "Every block, grouped by category: commands and clicks, events, logic, control, variables, text, numbers, lists, messages, moderation… in the language of the app.",
              ],
              [
                "Canvas (centre)",
                "Your bot. Each stack starts with a trigger and runs from top to bottom.",
              ],
              [
                "Side panel (right)",
                "**Valid** lists problems, **Preview** renders replies like Discord, **Simulate** runs a trigger, **JSON** shows the program, **Block** details the selection.",
              ],
              [
                "Toolbar (top)",
                "History, Templates, Find block, Jump, Outline, Embed Builder, Import / Export, Docs and Save.",
              ],
            ],
          },
        ],
      },
      {
        id: "stacking",
        heading: "How blocks fit together",
        blocks: [
          {
            type: "list",
            items: [
              "**Triggers** have a rounded cap: they start a stack and nothing snaps above them.",
              "**Actions** snap one below the other and run in that order.",
              "**C-shaped blocks** ([[logic:if]], loops, [[flow:cooldown]], a command's `do` slot) hold other blocks inside their mouth.",
              "**Values** plug into the slots of other blocks, and their shape tells what they hold.",
            ],
          },
          {
            type: "table",
            head: ["Shape", "Holds"],
            rows: [
              ["Round", "A text, a number or a date"],
              ["Pointed", "True or false: a comparison, a check"],
              ["Square", "A list or an object"],
            ],
          },
          {
            type: "p",
            text: "A block's shape tells you where it fits: if it does not snap, it does not belong there. Right-click a block to duplicate, disable, delete or get help on it.",
          },
        ],
      },
      {
        id: "find",
        heading: "Find a block fast",
        blocks: [
          {
            type: "p",
            text: 'Press `⌘/Ctrl + K` (or `/`) and type what you want to do: "ban", "embed", "cooldown". The search tolerates typos and inserts the block where you are working. `⌘/Ctrl + J` jumps to a block already on the canvas, and **Outline** (`⌘/Ctrl + Shift + O`) lists every trigger, subflow and variable, with the ones nothing uses.',
          },
        ],
      },
      {
        id: "templates",
        heading: "Templates",
        blocks: [
          {
            type: "p",
            text: "**Templates** loads a complete, working bot you can adapt: Welcome & Goodbye, Levels & XP, Reaction Roles, Moderation, Support Tickets, Dynamic Tickets, AutoMod & Voice Shield, Events & Invite Hub, and more. Change the texts, channels and roles, then save.",
          },
          {
            type: "p",
            text: "Each template is tagged **Free** or **Starter+**. Free templates answer commands, buttons and menus only, so any bot can save them. Starter+ templates use gateway events, which need [Starter, Pro, Ultra or Max](plans-and-billing#plans); on a Free or Nano bot their buttons are disabled and the dialog offers the Free version instead:",
          },
          {
            type: "table",
            head: ["Starter+ template", "Free version"],
            rows: [
              [
                "Welcome & Goodbye",
                "Verification Gate: rules with an “I accept” button that gives the member role",
              ],
              ["Levels & XP", "Levels with commands: `/claim-xp` once an hour and `/rank`"],
              ["Reaction Roles", "Role Menu: a select menu that gives or removes a role"],
              [
                "Moderation",
                "Moderation Commands: warnings, `/mute` and `/kick`, without the keyword filter",
              ],
            ],
          },
        ],
      },
      {
        id: "validation",
        heading: "Validation before saving",
        blocks: [
          {
            type: "p",
            text: "The editor checks your program continuously against Discord's limits. Problems appear on the faulty block and in the **Valid** tab: an empty required field, a command name Discord refuses, a message that is too long, or a trigger that needs a [privileged intent](discord-setup#privileged-intents). A program with errors cannot be saved.",
          },
        ],
      },
      {
        id: "history",
        heading: "Drafts, history and import",
        blocks: [
          {
            type: "list",
            items: [
              "**Drafts**: every change is kept as you work, in this browser and then on Disblock with your bot. Close the tab or switch device: the editor opens where you left off. A draft is not live: your bot changes when you press **Save**.",
              "**History**: every save is a version. Compare any version with the current one and restore it in one click.",
              "**Import / Export**: download the workspace as JSON, or load one, to back it up or copy a bot.",
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "One editor tab at a time",
            text: "Edit a bot in one tab at a time. When two tabs or devices changed it differently, the editor keeps the most recent draft and offers you the other.",
          },
        ],
      },
      {
        id: "browser-assistant",
        heading: "Ask your browser's assistant",
        blocks: [
          {
            type: "p",
            text: 'If your browser has an assistant that supports WebMCP, open a bot\'s blocks and ask it for what you want: "add a /rules command", "why does /ticket not answer?". It reads the blocks on screen, changes them in front of you and tries them in the simulator.',
          },
          {
            type: "p",
            text: "A notice says what it changed, and **Undo** takes it back in one step. It never saves: your bot only changes when you click **Save**. In Chrome, WebMCP is still being tested and has to be turned on in `chrome://flags`.",
          },
        ],
      },
      {
        id: "shortcuts",
        heading: "Keyboard shortcuts",
        blocks: [
          {
            type: "keys",
            items: [
              { keys: ["⌘/Ctrl", "K"], label: "Find and insert a block (also /)" },
              { keys: ["⌘/Ctrl", "J"], label: "Jump to a block on the canvas" },
              { keys: ["⌘/Ctrl", "Shift", "O"], label: "Open the workspace outline" },
              { keys: ["⌘/Ctrl", "D"], label: "Duplicate the selected block" },
              { keys: ["⌘/Ctrl", "E"], label: "Enable or disable the selected block" },
              { keys: ["⌘/Ctrl", "Z"], label: "Undo" },
              { keys: ["⌘/Ctrl", "Shift", "Z"], label: "Redo" },
              { keys: ["⌘/Ctrl", "S"], label: "Save and deploy" },
              { keys: ["?"], label: "Show every shortcut" },
            ],
          },
        ],
      },
    ],
  },
  triggers: {
    title: "Triggers: commands, components and events",
    summary:
      "Every stack starts with a trigger. Learn which ones exist, what each one receives and what it needs from Discord.",
    seoTitle: "Discord bot triggers: commands, buttons, events — Disblock",
    seoDescription:
      "Slash commands with options, context menus, buttons, select menus, modals, member and message events, schedules and subflows in Disblock.",
    sections: [
      {
        id: "overview",
        heading: "Overview",
        blocks: [
          {
            type: "table",
            head: ["Family", "Examples", "Needs"],
            rows: [
              [
                "Interactions",
                "[[trigger:when /… is used]], user and message menus, [[trigger:when button … is clicked]], select menus, modals",
                "Nothing: members start them",
              ],
              [
                "Gateway events",
                "member joins or leaves, message contains, reactions, bans, channels, roles, voice, polls, AutoMod",
                "Starter, Pro, Ultra or Max; some need a [privileged intent](discord-setup#privileged-intents)",
              ],
              [
                "Schedules",
                "[[trigger:every … minutes / hours / days]]",
                "Starter, Pro, Ultra or Max",
              ],
              [
                "Subflows",
                "[[flow:subflow …]], started by [[flow:run subflow …]]",
                "A trigger that runs it",
              ],
            ],
          },
        ],
      },
      {
        id: "slash-commands",
        heading: "Slash commands",
        blocks: [
          {
            type: "p",
            text: "[[trigger:when /… is used]] registers a native Discord command. Give it a name (lowercase, no spaces), a description shown in Discord's command picker, and choose **who can run** it. Use [[trigger:when /… group … subcommand … is used]] to build commands such as `/ticket open`.",
          },
          {
            type: "p",
            text: "Add **options** in the `options` slot: text, number, member, channel, role, true/false… each with its own name. Read the value anywhere with `{option.NAME}`. To design and validate a command's options and JSON against Discord's limits first, use the free [slash command builder](tools/discord-slash-command-builder) and import it directly into Disblock.",
          },
          {
            type: "p",
            text: "An option can suggest choices while someone types. For a list that never changes, write it in the option's `suggestions` field. To compute it, for example the items of a shop saved in a server variable, leave that field empty and add [[trigger:when someone types in the option …]] with **suggest the choices**. That trigger only reads: it can use logic, values and variables, but no action, and it does not count as an execution.",
          },
          {
            type: "blocks",
            caption: "A /warn command with a required member option.",
            blocks: [
              { kind: "trigger", label: "when /warn is used", detail: "Warn a member" },
              { kind: "option", label: "option member", detail: "member · required", indent: 1 },
              {
                kind: "action",
                label: "reply",
                detail: "{option.member} has been warned.",
                indent: 1,
              },
            ],
          },
        ],
      },
      {
        id: "command-translations",
        heading: "Translate your commands",
        blocks: [
          {
            type: "p",
            text: "Discord can show your commands to each member in the language of their app. Click **translations** on a command's block, or **Translations** in the toolbar to see every command of the bot, then choose the **main language**, the one your blocks are written in, and the languages to translate into, among those Discord supports.",
          },
          {
            type: "p",
            text: "Each text has its own row: the command's name and description, options, choices, subcommands and context menu entries. Enter goes to the next row, and **Missing only** keeps what is left to translate. A text with no translation shows in the main language.",
          },
          {
            type: "callout",
            tone: "tip",
            title: "What stays the same in every language",
            text: "In your blocks, an option keeps its original name: `{option.reason}` works even for a member who reads `raison`. The bot's replies are not translated: they show as you wrote them.",
          },
        ],
      },
      {
        id: "components",
        heading: "Buttons, select menus and modals",
        blocks: [
          {
            type: "p",
            text: "Messages can carry buttons and select menus, and a command can open a modal. Each component has an **ID** you choose. A matching trigger runs when someone uses it: [[trigger:when button … is clicked]], [[trigger:when a choice is made in menu …]], [[trigger:when form … is submitted]].",
          },
          {
            type: "callout",
            tone: "tip",
            title: "IDs must match exactly",
            text: "The ID on the button and the ID on its trigger must be identical. If a click does nothing, compare both first. Read the choice with `{selected}` and modal fields with `{modal.ID}`.",
          },
          {
            type: "p",
            text: "**Context menus** appear when members right-click a user or a message, under **Apps**: [[trigger:when … is picked in a member's menu]] and [[trigger:when … is picked in a message's menu]].",
          },
        ],
      },
      {
        id: "gateway-events",
        heading: "Gateway events",
        blocks: [
          {
            type: "p",
            text: "Event triggers run on their own when something happens in a server: a member joins or leaves, a message contains a word, a reaction is added, a member is banned, a channel or role is created, a voice state changes, a poll gets a vote, AutoMod acts…",
          },
          {
            type: "p",
            text: "In voice, [[trigger:when a member joins voice channel …]] and [[trigger:when a member leaves voice channel …]] run once when the member connects or disconnects, not when they mute themselves. With a channel, they also run for a member who comes from another channel or goes to one. [[trigger:when a member switches to voice channel …]] gives the channel they come from in `{voice.previous_channel}`.",
          },
          {
            type: "p",
            text: "To give each member a voice channel of their own, choose a channel to join in [[trigger:when a member joins voice channel …]] and put [[action:create temporary voice channel …]] under it. The bot creates the channel, moves the member in it and deletes it once nobody is left, bots included. A channel emptied while your bot was offline is deleted within a minute of its return.",
          },
          {
            type: "p",
            text: "Disblock asks Discord only for the events your blocks use. Two families are **privileged** and must also be enabled in the Developer Portal: member events ([[trigger:when a member joins]], [[trigger:when a member leaves]], [[trigger:when a member's roles or profile change]]) and message content ([[trigger:when a message contains]], [[trigger:when a message is edited]]). See [intents](discord-setup#privileged-intents).",
          },
          {
            type: "p",
            text: "Event triggers need a connection to Discord that stays open, so they are part of these [plans](plans-and-billing#plans): Starter, Pro, Ultra and Max. A Free or Nano bot answers commands, buttons, menus and modals, and can't save an event trigger.",
          },
        ],
      },
      {
        id: "schedules",
        heading: "Schedules",
        blocks: [
          {
            type: "p",
            text: "[[trigger:every … minutes / hours / days]] runs a stack on a timer: a daily message, a weekly reset of points, a reminder. [[trigger:every day at …]] runs at a local time instead: every day, on some days of the week or on one day of the month, in the time zone you choose. Scheduled triggers are part of these [plans](plans-and-billing#plans): Starter, Pro, Ultra and Max. A Free or Nano bot cannot save a program that contains one.",
          },
        ],
      },
      {
        id: "subflows",
        heading: "Subflows",
        blocks: [
          {
            type: "p",
            text: "A [[flow:subflow …]] is a named stack you write once and start from several triggers with [[flow:run subflow …]], for example the same logging steps after every moderation command. The **Outline** shows which triggers use each subflow.",
          },
        ],
      },
    ],
  },
  "logic-and-variables": {
    title: "Logic and saved variables",
    summary:
      "Make decisions with conditions, remember values per member, channel or server, rate-limit with cooldowns and call web APIs.",
    seoTitle: "Discord bot logic, variables and cooldowns — Disblock",
    seoDescription:
      "Use if/else, comparisons, role checks and loops; store points per member or per server; add cooldowns and HTTPS requests to your Disblock bot.",
    sections: [
      {
        id: "conditions",
        heading: "Conditions",
        blocks: [
          {
            type: "p",
            text: "[[logic:if / otherwise]] runs blocks only when a condition is true. Build conditions from comparisons (`=`, `≠`, `<`, `≥`…), text checks, [[logic:and / or / not]], [[logic:the member has role …]] and [[logic:the member can …]]. **Numbers**, **Text** and **Lists** hold random numbers, math and lists; **Control** holds loops, [[flow:wait]] and [[flow:stop here]].",
          },
          {
            type: "blocks",
            caption: "Only members with a Staff role can close a ticket.",
            blocks: [
              { kind: "trigger", label: "when /close is used", detail: "Close this ticket" },
              { kind: "logic", label: "if", detail: "the member has role Staff", indent: 1 },
              { kind: "action", label: "reply", detail: "Ticket closed.", indent: 2 },
            ],
          },
        ],
      },
      {
        id: "variables",
        heading: "Variables and their scopes",
        blocks: [
          {
            type: "p",
            text: "A variable has a name and a scope, picked in the block's menu. The scope decides who shares the value and how long it lives:",
          },
          {
            type: "table",
            head: ["Scope", "Lives", "Read it in a message"],
            rows: [
              ["this run", "Until the run ends", "`{var:NAME}`"],
              ["this member", "Forever, one value per member and per server", "`{member:NAME}`"],
              ["this user", "Forever, one value per user, on every server", "`{user:NAME}`"],
              ["this server", "Forever, one value per server", "`{guild:NAME}`"],
              ["this channel", "Forever, one value per channel", "`{channel:NAME}`"],
              ["this message", "Forever, one value per message", "`{message:NAME}`"],
              ["the whole bot", "Forever, one value for every server", "`{bot:NAME}`"],
            ],
          },
          {
            type: "p",
            text: "All but the variables of a run are **saved variables**: they survive restarts, deploys and new versions of your program. Use them for points, levels, counters or a ticket number. `{server:NAME}`, the former name of `{guild:NAME}`, still works.",
          },
          {
            type: "callout",
            tone: "note",
            title: "Free plan limit",
            text: "A Free bot keeps up to 5 saved variables, counted by scope and name, however many members or channels use them. Run variables do not count. Nano keeps 25, Starter 100; Pro, Ultra and Max remove the limit. See [plans](plans-and-billing#plans).",
          },
        ],
      },
      {
        id: "cooldowns",
        heading: "Cooldowns",
        blocks: [
          {
            type: "p",
            text: "[[flow:cooldown … for … seconds]] rate-limits a flow. Pick a scope (per member, channel or server, for example) and a name, then put in its `if it is still active` slot what happens while the cooldown runs, typically an ephemeral reply. Inside, `{cooldown.remaining}` gives the seconds left and `{cooldown.until}` a live Discord countdown.",
          },
          {
            type: "blocks",
            caption: "A daily reward, at most once every 24 hours per member.",
            blocks: [
              { kind: "trigger", label: "when /daily is used", detail: "Claim your reward" },
              {
                kind: "flow",
                label: "cooldown daily of this member",
                detail: "86400 s",
                indent: 1,
              },
              {
                kind: "action",
                label: "reply",
                detail: "Come back {cooldown.until}",
                indent: 2,
              },
              { kind: "variable", label: "add to coins of this member", detail: "50", indent: 1 },
            ],
          },
        ],
      },
      {
        id: "http",
        heading: "Calling a web API",
        blocks: [
          {
            type: "p",
            text: "The [[flow:HTTP]] block in **HTTP & webhooks** sends a request to an external HTTPS address and makes its answer available to the next blocks: `{http.status}`, `{http.ok}`, `{http.body}` and `{http.json.PATH}` to read one field of a JSON answer.",
          },
        ],
      },
    ],
  },
  "messages-and-placeholders": {
    title: "Messages, embeds and placeholders",
    summary:
      "Reply, send, react and DM; design embeds; and fill your texts with live values using placeholders.",
    seoTitle: "Discord messages, embeds and placeholders — Disblock Docs",
    seoDescription:
      "Send replies and messages, build embeds with buttons, and use placeholders like {user}, {option.NAME} or {member:points} in your Disblock bot.",
    sections: [
      {
        id: "sending",
        heading: "Replying and sending",
        blocks: [
          {
            type: "list",
            items: [
              "[[action:reply]] answers the interaction that started the flow. Tick **ephemeral** so only the member sees the answer.",
              "[[action:send]] posts a message in a channel you choose, for example a welcome channel.",
              "[[action:react with]] adds an emoji to the triggering message; other blocks DM a member, edit or delete messages, pin them or start threads.",
            ],
          },
          {
            type: "p",
            text: "Message texts take Discord's Markdown: bold, headings, quote blocks, code blocks, spoilers. The free [text formatting preview](tools/discord-text-formatting) shows how a message will look and lists every syntax.",
          },
        ],
      },
      {
        id: "embeds",
        heading: "Embeds and components",
        blocks: [
          {
            type: "p",
            text: "Embeds are the rich cards with a colour bar, title, fields and images. Open **Embed Builder** in the editor's toolbar to design one visually, check it in **Preview**, then insert it. Attach buttons and select menus with the **Buttons, menus & forms** blocks, and handle them with their [triggers](triggers#components). To draft one before signing in, the free [embed builder](tools/discord-embed-builder) exports Discord's JSON and opens the embed in Disblock; the [components builder](tools/discord-components-builder) builds button rows and select menus, and the [colour picker](tools/discord-color-picker) checks role and embed colours in dark and light themes.",
          },
          {
            type: "p",
            text: "For a freer layout, the **Layout** blocks go in the buttons and menus slot of a message: text, a section with an image or a button beside it, an image gallery, a separator, and a coloured container that groups them with your buttons and menus. The message's own text is shown first.",
          },
          {
            type: "list",
            items: [
              "Discord refuses an embed or a poll in the same message as a layout block; the editor says so before you save.",
              "A message holds at most 40 components and 4,000 characters in all, counting what containers and sections hold.",
              "A message sent with a layout keeps one: editing its buttons, menus or layout replaces everything it shows, and it can never take an embed again. A plain message can become a layout.",
              "To edit such a message by its ID, use layout blocks as well: with a text alone, Discord refuses the edit.",
            ],
          },
        ],
      },
      {
        id: "warnings",
        heading: "Warnings",
        blocks: [
          {
            type: "p",
            text: "[[action:warn member …]] keeps a warning against a member, with its reason, its date and who gave it. [[variable:number of warnings of …]] counts them, including one given just before in the same run: compare it to 3 to time out or kick at the third one. [[variable:warnings of … as …]] gives the list, ready for [[action:show the list … in pages]].",
          },
          {
            type: "list",
            items: [
              "The member must be named by the event: who triggered it, its target, or a member given in an option, a menu, a form or the text of the message. You can also choose a member in the block.",
              "Each warning has a number, shown in the list. [[action:erase warning number …]] uses it, and [[action:erase every warning of …]] starts again from zero.",
              "Warnings belong to one server, and a member can have up to 100 of them there. They are on every plan, and do not count as saved variables.",
              "Two moderators can warn the same member at once: both warnings are counted.",
              "A member warned because of their own message has no moderator on the warning: the bot gave it.",
            ],
          },
        ],
      },
      {
        id: "questions-and-lists",
        heading: "Questions and long lists",
        blocks: [
          {
            type: "p",
            text: "[[action:ask to confirm]] shows a question with two buttons, for example before a ban, and runs the actions you place under the one clicked. [[action:show the list … in pages]] replies with a list and buttons to turn its pages, for example a leaderboard or a shop. You add no button and no trigger: Disblock makes these buttons and answers them.",
          },
          {
            type: "list",
            items: [
              "Both need someone to click: they work after a command, a button, a menu or a form.",
              "Only the person who ran the command can use these buttons, for 15 minutes. A question is answered once, even with a double click, and a restart of the bot does not lose it.",
              "The run ends when it asks to confirm, even inside a condition or a loop: put everything that follows under one of the two buttons. The options, the target and this run's variables are still there; saved variables are read again.",
              "The click counts as a second execution. Turning a page runs nothing and does not count.",
              "If you change that command before the answer, nothing is done and the bot asks to run it again.",
              "Component IDs that start with `disblock:` are reserved for these buttons.",
            ],
          },
        ],
      },
      {
        id: "cloud",
        heading: "Images from your Cloud",
        blocks: [
          {
            type: "p",
            text: "Open **Cloud** in the sidebar to import your images once and show them in the messages of any of your bots. PNG, JPEG, WebP and the other formats your browser reads are accepted, except SVG; they are reduced to 2048 pixels, and an animated image keeps its first frame only.",
          },
          {
            type: "list",
            items: [
              "In an embed's image, thumbnail, author or footer icon, click the field, then **Choose from my Cloud**. The Embed Builder and the image editor have the same button.",
              "The bot sends the image as a file with its message: no public link to it exists, and nobody else's bot can use it.",
              "Deleting an image tells you which bots show it. Their next messages are sent without it.",
            ],
          },
          {
            type: "p",
            text: "The space of your account depends on its bots' [plans](plans-and-billing#plans).",
          },
        ],
      },
      {
        id: "placeholders",
        heading: "Placeholders",
        blocks: [
          {
            type: "p",
            text: "Any text field accepts placeholders between braces, replaced when the block runs. Type `{` and the editor suggests those that exist at this point of the flow: the command's options, your variables, what an earlier block created. Arrow keys and **Enter** insert one. The most used are:",
          },
          {
            type: "table",
            head: ["Placeholder", "Becomes"],
            rows: [
              ["`{user}`", "A mention of the member who started the flow"],
              ["`{user.name}`, `{user.id}`", "Their name, their ID"],
              ["`{target}`", "The user targeted by a menu or a member event"],
              ["`{channel}`, `{channel.name}`", "The current channel, as a link or a name"],
              ["`{message.content}`", "The text of the triggering message"],
              ["`{option.NAME}`", "The value of a command option"],
              ["`{selected}`, `{modal.ID}`", "A select menu choice, a modal field"],
              ["`{var:NAME}`, `{member:NAME}`, `{guild:NAME}`", "A variable's value"],
              [
                "`{created.channel}`, `{created.role}`",
                "A channel or role created earlier in the flow",
              ],
              ["`{now.unix}`", "The time, for Discord timestamps like `<t:{now.unix}:R>`"],
            ],
          },
          {
            type: "p",
            text: "The editor underlines a placeholder that cannot work and says why: a misspelt name, an option the command does not have, a value created by a block placed later. **Sometimes empty** marks the ones a run may not have, such as `{member:NAME}` in a direct message. Nothing stops you from saving: these are warnings.",
          },
          {
            type: "p",
            text: "The free [timestamp generator](tools/discord-timestamp-generator) shows the seven `<t:…>` styles and how members see each one.",
          },
        ],
      },
      {
        id: "mentions",
        heading: "Safe mentions",
        blocks: [
          {
            type: "callout",
            tone: "note",
            title: "No surprise pings",
            text: "Values that come from members (options, message content, modal fields) can mention users but never `@everyone`, `@here` or a role. Someone typing `@everyone` into your command cannot make your bot ping the whole server.",
          },
        ],
      },
    ],
  },
  "testing-and-activity": {
    title: "Test, simulate and read activity",
    summary:
      "Try flows before your members do, save test scenarios, then follow every run and error from the Activity page.",
    seoTitle: "Test and debug your Discord bot — Disblock Docs",
    seoDescription:
      "Simulate triggers without Discord, save test scenarios, preview replies and read the execution log and usage stats of your Disblock bot.",
    sections: [
      {
        id: "simulate",
        heading: "Simulate without Discord",
        blocks: [
          {
            type: "p",
            text: "In the editor's side panel, **Simulate** runs a trigger of the current workspace, even unsaved, with sample values: who ran it, the options, the message. It shows each step taken, the variables written and the replies, rendered like Discord. Nothing is sent to Discord and saved variables are not touched.",
          },
        ],
      },
      {
        id: "scenarios",
        heading: "Test scenarios",
        blocks: [
          {
            type: "p",
            text: "Save a simulation as a **scenario** with the text the reply must contain. Replay all of them after a change to catch regressions in a click. Scenarios are kept in this browser.",
          },
        ],
      },
      {
        id: "activity",
        heading: "The Activity page",
        blocks: [
          {
            type: "p",
            text: "Every real run is logged: the trigger, when it ran, how long it took and, if it failed, the error. Filter by status or trigger, or search an error message. Above the log, usage analytics show total runs, success rate, average and p95 latency, daily runs and your busiest triggers.",
          },
          {
            type: "p",
            text: "The bot's **Overview** shows its connection status and its last five runs at a glance.",
          },
        ],
      },
      {
        id: "reading-errors",
        heading: "Reading an error",
        blocks: [
          {
            type: "list",
            items: [
              "**Missing Permissions** or **403**: the bot lacks a permission in that channel, or its role is below the role it manages. See [permissions](discord-setup#permissions).",
              "**Unknown Channel / Role / Message**: an ID in a block points to something deleted, or in another server.",
              "**monthly DCU limit reached**: the bot used its DCU for the month. See [plans](plans-and-billing#limits).",
            ],
          },
        ],
      },
      {
        id: "outgoing-webhooks",
        heading: "Hear about it on your own server",
        blocks: [
          {
            type: "p",
            text: "**Settings → Outgoing webhooks** lists addresses Disblock calls when something happens to the bot: a deployment that succeeded or failed, errors gathered every 5 minutes, a token Discord refuses, the monthly DCU limit, or a suspension. **Send a test** tries the address right away.",
          },
          {
            type: "p",
            text: "Each request is a signed JSON POST in the [Standard Webhooks](https://www.standardwebhooks.com) format, whose libraries check the signature with the secret shown when you create the webhook. Your server has 10 seconds to answer with a 2xx status.",
          },
          {
            type: "p",
            text: "Otherwise Disblock tries again up to 6 times over a day and a half. **Show deliveries** says what your server answered, and **Send again** repeats a delivery. After 3 days without a success, the webhook is turned off until you turn it on again.",
          },
        ],
      },
    ],
  },
  "discord-setup": {
    title: "Intents, permissions and HTTP interactions",
    summary:
      "Invite the bot with the right permissions, enable privileged intents, and set up presence, tokens and HTTP interactions.",
    seoTitle: "Discord intents, permissions, endpoint — Disblock Docs",
    seoDescription:
      "Enable Server Members and Message Content intents, fix role hierarchy, set an Interactions Endpoint URL, presence and token for your Disblock bot.",
    sections: [
      {
        id: "invite",
        heading: "Inviting the bot",
        blocks: [
          {
            type: "p",
            text: "**Settings → Servers → Add to a server** opens Discord's invite screen with the permissions your blocks need, listed under **Included permissions**. After adding blocks that need more (moderation, channel management…), invite the bot again with the new link: Discord updates its permissions.",
          },
        ],
      },
      {
        id: "privileged-intents",
        heading: "Privileged intents",
        blocks: [
          {
            type: "p",
            text: "Discord hides some events unless the application turns them on. **Settings → Privileged intents** shows, for each one, whether your triggers need it and whether it is enabled on Discord:",
          },
          {
            type: "table",
            head: ["Intent", "Needed by"],
            rows: [
              [
                "Server Members Intent",
                "member joins, member leaves, member roles or profile update",
              ],
              ["Message Content Intent", "message contains, message is edited"],
            ],
          },
          {
            type: "steps",
            items: [
              {
                title: "Open the bot's page",
                text: "Click **Open the bot's intents**, or go to your application's **Bot** page in the Developer Portal.",
              },
              {
                title: "Enable the intents",
                text: "Under **Privileged Gateway Intents**, turn on the ones marked **Required by triggers**, then **Save Changes**.",
              },
              {
                title: "Refresh the status",
                text: "Back in Disblock, click **Refresh status**. The bot reconnects with the new intents.",
              },
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Bots in 100 servers or more",
            text: "Past 100 servers, Discord requires verification before granting privileged intents. Smaller bots just switch them on.",
          },
        ],
      },
      {
        id: "permissions",
        heading: "Permissions and role order",
        blocks: [
          {
            type: "p",
            text: "A bot can only give, remove or moderate roles that sit **below its own role**. In **Server Settings → Roles**, drag the bot's role above the roles it manages. Channel permission overrides also apply: if the bot cannot see or write in a channel, it cannot post there. The free [permissions calculator](tools/discord-permissions-calculator) turns a permission integer into the permissions it grants, and back.",
          },
        ],
      },
      {
        id: "http-interactions",
        heading: "HTTP interactions",
        blocks: [
          {
            type: "p",
            text: "Discord can deliver commands, buttons, menus and modals to a web address instead of the bot's live connection. Disblock gives each bot its own address and verifies every request's signature.",
          },
          {
            type: "steps",
            items: [
              {
                title: "Copy the endpoint",
                text: "In **Settings → HTTP interactions**, click **Copy URL**.",
              },
              {
                title: "Paste it in Discord",
                text: "In the application's **General Information** page, paste it into **Interactions Endpoint URL** and save.",
              },
              {
                title: "Let Discord check it",
                text: "Discord verifies the address immediately. Once it is accepted, interactions arrive through it.",
              },
            ],
          },
        ],
      },
      {
        id: "presence",
        heading: "Presence, hosting and token",
        blocks: [
          {
            type: "list",
            items: [
              '**Bot presence**: choose Online, Idle, Do Not Disturb or Invisible, and an activity such as "Watching server tickets". It applies live and survives restarts. Choosing it needs Starter, Pro, Ultra or Max.',
              "**Hosting**: start or stop the bot from its header. A stopped bot disconnects and does not answer.",
              "**Bot token**: after resetting it in the Developer Portal, paste the new one here. Blocks and variables are kept.",
            ],
          },
        ],
      },
    ],
  },
  "plans-and-billing": {
    title: "Plans, limits and billing",
    summary:
      "What Free, Nano, Starter, Pro, Ultra and Max include, what a DCU is, how credits work, and how to manage a subscription.",
    seoTitle: "Disblock plans, limits and billing — Docs",
    seoDescription:
      "Compare Disblock's plans, from Free to Max: DCU per month, servers, variables, events and schedules; credits; upgrade, change or cancel.",
    sections: [
      {
        id: "plans",
        heading: "Free, Nano, Starter, Pro, Ultra and Max",
        blocks: [
          {
            type: "p",
            text: "Plans apply **per bot**: you can keep one bot on Free and upgrade another. Each account hosts up to 3 Free bots; paid bots don't count.",
          },
          {
            type: "table",
            head: ["", "Free", "Nano", "Starter", "Pro", "Ultra", "Max"],
            rows: [
              ["Price per month", "€0", "€1.99", "€3.99", "€7.99", "€15.99", "€31.99"],
              ["Price per year", "€0", "€20", "€40", "€80", "€160", "€320"],
              ["Triggers", "Interactions", "Interactions", "All", "All", "All", "All"],
              ["DCU per month", "1,000", "5,000", "10,000", "25,000", "60,000", "150,000"],
              ["Servers", "50", "100", "250", "1,000", "5,000", "25,000"],
              ["Saved variables", "5", "25", "100", "Unlimited", "Unlimited", "Unlimited"],
              [
                "Execution history",
                "7 days",
                "7 days",
                "14 days",
                "30 days",
                "90 days",
                "180 days",
              ],
              ["Program versions", "Last 10", "Last 20", "Last 30", "Last 50", "All", "All"],
              ["Cloud images", "20 MB", "+ 100 MB", "+ 500 MB", "+ 5 GB", "+ 20 GB", "+ 50 GB"],
              ["Custom status", "—", "—", "Included", "Included", "Included", "Included"],
              ["“Made with Disblock” footer", "Yes", "—", "—", "—", "—", "—"],
              ["Outgoing webhooks", "1", "1", "2", "3", "10", "25"],
              ["Priority support", "—", "—", "—", "—", "Included", "Included"],
            ],
          },
          {
            type: "p",
            text: "**Interactions** are slash commands, context menus, buttons, select menus and modals. **All** adds gateway events (members joining, messages, reactions, bans…) and scheduled tasks. Prices include tax; the yearly price is two months free. The amount and renewal terms are confirmed by Stripe before you pay.",
          },
        ],
      },
      {
        id: "limits",
        heading: "How limits work",
        blocks: [
          {
            type: "list",
            items: [
              "A run, each time a trigger fires, costs **1 DCU** (Disblock Compute Unit), whatever it does. Each large image it draws adds to it: 1 DCU above 500,000 pixels, such as 1280 × 720, and 2 above 2 million, such as 2048 × 2048. The image editor shows what each size costs.",
              "When a bot reaches its monthly DCU, it spends your account's [credits](plans-and-billing#credits). Without credits, or past the monthly credit cap you set on the bot, new runs are refused until the next month, and the Activity log shows **monthly DCU limit reached**.",
              "Saving a program that needs a higher plan (an event trigger or a schedule below Starter, or more saved variables than the plan keeps) is refused: the editor selects the block and offers **Upgrade this bot**.",
              "The Cloud belongs to your account: 20 MB and 50 images, to which each bot on a paid plan adds its own space (Nano 100 MB, Starter 500 MB, Pro 5 GB, Ultra 20 GB, Max 50 GB). When a plan ends, your images are kept and still shown; only new imports wait until there is room.",
              "A bot in more servers than its plan allows answers commands with a notice and ignores events until it is upgraded or leaves servers. The count is refreshed every hour.",
              "Bots created before plans existed keep their event triggers on Free for 30 days; the bot's overview shows the date.",
              "A Free bot adds **Made with Disblock** as the footer of the last embed of each message, unless you give that embed a footer, and as a small last line of a message made with layout blocks; plain text messages are unchanged. The editor's preview and simulator show it.",
              "A Free bot also shows **Made by Disblock** at the end of its bio, after your own text, and as its status when it has one. Upgrading the bot removes every mention.",
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Checked by the server",
            text: "Limits are enforced by Disblock's servers, not the browser: what the dashboard shows always matches what the bot can do.",
          },
        ],
      },
      {
        id: "credits",
        heading: "Credits",
        blocks: [
          {
            type: "p",
            text: "Credits are prepaid and shared by all the bots of your account. Add €5, €10 or €20 from **Account → Credits and usage**. When a bot passes its monthly DCU, it buys 1,000 more for €0.50, as many times as needed. Nothing is billed after the fact: with no credits left, the bot stops at its limit.",
          },
          {
            type: "p",
            text: "The same page shows your balance, every top-up and purchase, and each bot's DCU this month.",
          },
          {
            type: "p",
            text: "To keep one bot from emptying your credits, set a **Monthly credit cap** on its Billing page, in steps of €0.50. At the cap, the bot stops until next month even if you have credits left, and the Activity log says so; raising the cap starts it again at once. A cap of 0 never spends credits. Without a cap, only your balance limits it.",
          },
        ],
      },
      {
        id: "upgrade",
        heading: "Upgrade a bot",
        blocks: [
          {
            type: "steps",
            items: [
              { title: "Open the bot's Billing page", text: "From the bot's menu." },
              {
                title: "Pick a period",
                text: "Monthly, or yearly to get two months free.",
              },
              {
                title: "Choose Nano, Starter, Pro, Ultra or Max",
                text: "Pay on Stripe's secure page. The plan applies as soon as Stripe confirms the payment.",
              },
            ],
          },
        ],
      },
      {
        id: "manage",
        heading: "Change plan, invoices and cancellation",
        blocks: [
          {
            type: "p",
            text: "**Manage subscription** opens Stripe's customer portal: move a bot to another plan, download invoices, change your card, switch period or cancel. A cancelled subscription stays active until the end of the paid period, and you can resume it until then. If a payment fails, the bot runs on Free until it is settled.",
          },
        ],
      },
    ],
  },
  "security-and-data": {
    title: "Security and your data",
    summary:
      "How Disblock protects your bot token and your servers, what stays in your browser, and how to export or delete your data.",
    seoTitle: "Security, privacy and data export — Disblock Docs",
    seoDescription:
      "How Disblock encrypts bot tokens, limits Discord intents and mentions, keeps editor data in your browser, and lets you export or delete your account.",
    sections: [
      {
        id: "token",
        heading: "Your bot token",
        blocks: [
          {
            type: "p",
            text: "Tokens are encrypted with AES-256-GCM, bound to their bot, before they are stored. They are only used to connect your bot to Discord and are never sent back to the browser, not even to you.",
          },
        ],
      },
      {
        id: "least-privilege",
        heading: "Least privilege",
        blocks: [
          {
            type: "list",
            items: [
              "The bot connects with only the Discord events its blocks use.",
              "The invite link asks only for the permissions its blocks use.",
              "Values typed by members can never ping `@everyone`, `@here` or roles.",
            ],
          },
        ],
      },
      {
        id: "browser-data",
        heading: "What stays in your browser",
        blocks: [
          {
            type: "p",
            text: "The editor keeps canvas preferences, the block search index and test scenarios in your browser's storage, and none of it is sent to Disblock. Drafts are kept there too, and on Disblock with your bot until you save or discard them. Clearing your browser data removes the local copies; drafts, saved programs and their history stay on the server.",
          },
        ],
      },
      {
        id: "export-delete",
        heading: "Export or delete your data",
        blocks: [
          {
            type: "list",
            items: [
              "**Account → Export your data** downloads a JSON copy of your account, bots, programs, run history, saved variables, outgoing webhooks and API access. Tokens and secrets are never included. It also links to your Cloud images for 7 days.",
              "**Settings → Remove the bot** stops hosting one bot and deletes its slash commands from Discord. The application stays yours in the Developer Portal.",
              "**Account → Delete account** permanently removes your account, bots, programs, logs and variables, and cancels any subscription first. This cannot be undone. Your Cloud images are deleted too.",
            ],
          },
          {
            type: "p",
            text: "The [privacy policy](privacy) details what is collected, where it is hosted and your rights.",
          },
        ],
      },
    ],
  },
  troubleshooting: {
    title: "Troubleshooting",
    summary: "Fixes for the problems we see most, from missing commands to permission errors.",
    seoTitle: "Troubleshooting your Discord bot — Disblock Docs",
    seoDescription:
      "Fix slash commands that don't appear, events that never fire, Missing Permissions errors, failed interactions, token problems and plan limits in Disblock.",
    sections: [
      {
        id: "commands",
        heading: "Commands and interactions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "command-missing",
                question: "My slash command doesn't show up in Discord",
                answer: [
                  "Check that you saved: commands are registered with Discord on save. Then reload Discord (`Ctrl/⌘ + R`), it caches the command list.",
                  "If the command is greyed out or missing for some members, check its **who can run** setting. If the bot was invited without the commands scope, invite it again from **Settings → Servers**.",
                ],
              },
              {
                id: "interaction-failed",
                question: 'Discord says "This interaction failed"',
                answer: [
                  "Discord shows this when no answer arrives within 3 seconds. Check that the bot is running in its **Overview**, then look for the run in **Activity**: an error there tells you which block failed.",
                  "For a button, select menu or modal, make sure its ID matches the ID of a trigger exactly. If you set an [Interactions Endpoint URL](discord-setup#http-interactions), make sure it is the one shown in Settings. When debugging a user, channel or message ID, the free [snowflake decoder](tools/discord-snowflake-decoder) extracts IDs from links or mentions and shows when they were created.",
                ],
              },
              {
                id: "button-nothing",
                question: "Clicking a button does nothing",
                answer: [
                  "Every button needs a [[trigger:when button … is clicked]] trigger with exactly the same ID. Link buttons open a URL and never start a trigger.",
                ],
              },
            ],
          },
        ],
      },
      {
        id: "events",
        heading: "Events and permissions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "events-never-fire",
                question: "Member join or message triggers never fire",
                answer: [
                  "They need privileged intents. In **Settings → Privileged intents**, any line marked **Required by triggers** but not enabled must be switched on in the Developer Portal. See [the steps](discord-setup#privileged-intents).",
                ],
              },
              {
                id: "missing-permissions",
                question: "Missing Permissions (403) when posting or moderating",
                answer: [
                  "Move the bot's role above every role it gives, removes or moderates, in **Server Settings → Roles**. Then check the channel's permission overrides.",
                  "If you added blocks that need new permissions, invite the bot again from **Settings → Servers**: the new link includes them.",
                ],
              },
            ],
          },
        ],
      },
      {
        id: "bot-account",
        heading: "Bot, token and plan",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "bot-offline",
                question: "The bot is offline or the token is rejected",
                answer: [
                  "If the token was reset in the Developer Portal, or Discord reset it after a leak, paste the new one in **Settings → Bot token**. Blocks and variables are kept.",
                  "If the bot shows **Stopped**, start it again from its header.",
                ],
              },
              {
                id: "save-refused",
                question: "Saving is refused because of the Free plan",
                answer: [
                  "Programs with an event trigger, a scheduled trigger, or more saved variables than the plan keeps need a [higher plan](plans-and-billing#upgrade). The editor selects the block that needs it: remove it or merge variables, or upgrade the bot.",
                ],
              },
              {
                id: "limit-reached",
                question: 'Activity shows "monthly DCU limit reached"',
                answer: [
                  "The bot used its DCU for the month (1,000 on Free) and either your account has no [credits](plans-and-billing#credits) left, or the bot spent its monthly credit cap: the message then says so. It answers again next month, right away once you add credits or raise the cap, or once it is on a higher plan.",
                ],
              },
              {
                id: "lost-changes",
                question: "My unsaved changes are gone",
                answer: [
                  "Drafts are saved on Disblock as you edit. If you were offline, the latest changes are still in the browser you used: open the editor there, online, and they are sent. Otherwise, look in **History** for the last version you saved.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};
