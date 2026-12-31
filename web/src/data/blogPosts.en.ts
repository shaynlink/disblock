/** All eight launch blog posts in English: loaded only on English blog pages. */
import type { BlogArticles } from "./blogData.ts";

export const BLOG_POSTS_EN: BlogArticles = {
  "welcome-bot-without-code": {
    title: "How to make a Discord welcome bot without code",
    summary:
      "Build a Discord welcome bot visually with Disblock: greet members automatically on Starter or run a Free verification gate over HTTP interactions.",
    seoTitle: "Discord Welcome Bot Without Code | Disblock",
    seoDescription:
      "Build a Discord welcome bot without writing code: automatic join embeds and roles on Starter, or a Free verification gate that never sleeps.",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "You can build a Discord welcome bot without code by snapping a trigger to a message and a role block in Disblock. If you want an automatic message the instant someone joins, you need the [[trigger:when a member joins]] gateway trigger on Starter (€3.99/month per bot). If you want to stay on the Free plan (€0), use a `/verify-panel` slash command and button gate so members click to get their role over HTTP interactions.",
          },
        ],
      },
      {
        id: "free-vs-pro",
        heading: "Free route vs. Starter automatic join messages",
        blocks: [
          {
            type: "p",
            text: "Discord splits bot events into two paths: **interactions** (commands, buttons, menus) and **gateway events** (members joining, messages, reactions). A Free bot in Disblock runs on HTTP interactions alone, holds no persistent WebSocket session, and never goes to sleep.",
          },
          {
            type: "table",
            head: ["Approach", "Plan", "How it welcomes members"],
            rows: [
              [
                "[Verification Gate](templates/verification-gate)",
                "Free (€0)",
                "Posts rules with `/verify-panel`; clicking “I accept” grants the member role and increments `{server:verified_members}`.",
              ],
              [
                "[Welcome & Goodbye](templates/welcome)",
                "Starter (€3.99/month)",
                "Fires automatically on [[trigger:when a member joins]] and [[trigger:when a member leaves]], assigns a starter role, and counts `{server:member_joins}`.",
              ],
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Privileged intent for join events",
            text: "Automatic join and leave triggers require the **Server Members** privileged intent in the Discord Developer Portal. The Free [Verification Gate](templates/verification-gate) template needs no privileged intents at all.",
          },
        ],
      },
      {
        id: "setup-steps",
        heading: "Build your welcome flow in four steps",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Design your welcome embed",
                text: "Draft the card in the [Embed builder](tools/discord-embed-builder) to check character limits and colours before moving into your bot.",
              },
              {
                title: "Pick the matching template",
                text: "Choose [Verification Gate](templates/verification-gate) for a Free bot, or [Welcome & Goodbye](templates/welcome) on a Starter bot.",
              },
              {
                title: "Wire channels, roles and timestamps",
                text: "Fill in your channel and role IDs, add dynamic dates with the [Timestamp generator](tools/discord-timestamp-generator), check bold text, headings and quotes in the [Text formatting preview](tools/discord-text-formatting), and fill in names with [messages and placeholders](messages-and-placeholders).",
              },
              {
                title: "Test in the simulator and save",
                text: "Run the flow inside the Disblock simulator, then press Save. Your commands and triggers go live in seconds.",
              },
            ],
          },
          {
            type: "blocks",
            caption: "A Starter welcome stack triggered when a new member joins.",
            blocks: [
              { kind: "trigger", label: "when a member joins", detail: "Server Members intent" },
              {
                kind: "action",
                label: "send",
                detail: "Welcome {user} to {server}! Member #{server:member_joins}",
                indent: 1,
              },
              { kind: "role", label: "give role …", detail: "@Member", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "For the Free path, replace the join trigger with [[trigger:when /… is used]] to post a button with [[action:button … style blue ID …]], then handle clicks with [[trigger:when button … is clicked]] and [[role:give role …]]. See [triggers](triggers) for the full list of interaction blocks.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "free-watermark",
                question: "Does a Free welcome bot show a Disblock watermark?",
                answer: [
                  "Free bots add a small “Made with Disblock” footer to the last embed of rich messages. Plain text messages stay untouched, and upgrading that bot to Nano (€1.99/month) removes the footer automatically.",
                ],
              },
              {
                id: "role-hierarchy",
                question: "Why does the bot fail to give the starter role?",
                answer: [
                  "Discord blocks a bot from assigning any role sitting above or equal to the bot's own highest role. Move the bot's role higher in **Server Settings → Roles**.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "reaction-roles-vs-select-menu-roles": {
    title: "Reaction roles vs. select-menu roles on Discord",
    summary:
      "Compare Discord reaction roles and select-menu roles: UX, setup limits, Free vs Starter hosting, and which Disblock template to pick.",
    seoTitle: "Reaction Roles vs Select Menu Roles | Disblock",
    seoDescription:
      "Should your Discord server use emoji reaction roles or dropdown select menus? Compare limits, member experience, and Free vs Starter bot setup.",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "Select-menu roles are cleaner for most Discord servers because members pick from named options in a dropdown, get a private confirmation, and never hit the 20-reaction cap per message. In Disblock, select-menu roles also run on the Free plan (€0) using [[trigger:when a choice is made in menu …]], whereas emoji reaction roles require Starter (€3.99/month) because [[trigger:when reaction … is added]] is a gateway event.",
          },
        ],
      },
      {
        id: "side-by-side",
        heading: "How the two approaches compare",
        blocks: [
          {
            type: "table",
            head: ["Criteria", "Select-menu roles", "Reaction roles"],
            rows: [
              ["Member UX", "Dropdown with labels and descriptions", "Click emoji under a message"],
              [
                "Options per message",
                "Up to 25 options per menu (5 rows)",
                "Up to 20 emoji reactions",
              ],
              [
                "Confirmation",
                "Private ephemeral reply per member",
                "Public reaction count changes",
              ],
              [
                "Disblock plan",
                "Free (€0) via [Role Menu](templates/role-menu)",
                "Starter (€3.99/month) via [Reaction Roles](templates/reaction-roles)",
              ],
              [
                "Idle behaviour",
                "Never sleeps on HTTP interactions",
                "Requires gateway connection",
              ],
            ],
          },
        ],
      },
      {
        id: "how-both-work",
        heading: "How both work in Disblock",
        blocks: [
          {
            type: "p",
            text: "With the Free [Role Menu](templates/role-menu) template, a `/roles-panel` command built with [[trigger:when /… is used]] sends an embed attached to a [[action:choice menu ID … hint …]] block and [[action:menu option … value …]] entries. When a member picks an option, [[trigger:when a choice is made in menu …]] checks [[logic:the member has role …]] inside [[logic:if …]], toggles the role with [[role:give role …]] or [[role:remove role …]], and sends an ephemeral [[action:reply …]].",
          },
          {
            type: "blocks",
            caption: "A Free select-menu role toggle with an ephemeral confirmation.",
            blocks: [
              { kind: "trigger", label: "when a choice is made in menu …", detail: "roles_menu" },
              { kind: "logic", label: "if …", detail: "the member has role {selected}", indent: 1 },
              { kind: "role", label: "remove role …", detail: "{selected}", indent: 2 },
              { kind: "action", label: "reply …", detail: "Role removed (ephemeral)", indent: 2 },
            ],
          },
          {
            type: "p",
            text: "With the Starter [Reaction Roles](templates/reaction-roles) template, two gateway triggers—[[trigger:when reaction … is added]] and [[trigger:when reaction … is removed]]—watch a message ID and add or remove the role automatically. Read [triggers](triggers) for the difference between interaction triggers and gateway events.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "when-reaction-roles",
                question: "When are reaction roles still worth using?",
                answer: [
                  "Reaction roles make sense when you want a single one-click emoji directly beneath an announcement or rules post and your bot is already on Starter (€3.99/month) for other gateway events.",
                ],
              },
              {
                id: "multiple-menus",
                question: "Can I have several role menus on one Free bot?",
                answer: [
                  "Yes. Disblock imposes no cap on the number of slash commands, buttons, or select menus on a Free bot—just give each menu its own ID.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-levels-system": {
    title: "How to build a Discord levels and XP system",
    summary:
      "Set up persistent XP, cooldowns and /rank cards in Disblock: command-based XP on Free or reaction-based XP on Starter.",
    seoTitle: "Discord Levels and XP System | Disblock",
    seoDescription:
      "Build a Discord XP and leveling bot without code: use command-based XP on Disblock Free or automatic reaction XP on Starter.",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "A Discord levels system stores an XP counter and a level number per member, protected by a cooldown so nobody can farm points every second. On Disblock Free (€0), members run `/claim-xp` and `/rank` within your bot's 5 saved variables using [Levels with commands](templates/command-levels). On Starter (€3.99/month), [Levels & XP](templates/levels) adds automatic XP when members react to messages.",
          },
        ],
      },
      {
        id: "variables-and-cooldowns",
        heading: "Variables, cooldowns and Free vs. Starter limits",
        blocks: [
          {
            type: "p",
            text: "Every Free bot includes **5 saved variables** and **1,000 DCU a month** (a command or a click uses one), which is enough for a full command-based leveling system (`xp` and `level` per member). Starter (€3.99/month) raises it to **10,000 DCU a month** and saved variables to **100**, and adds gateway triggers such as [[trigger:when reaction … is added]] and [[trigger:when a message is posted]].",
          },
          {
            type: "callout",
            tone: "tip",
            title: "Use member-scoped variables",
            text: "Member variables are stored automatically per user and server—no SQL database or external JSON file to host. Check [logic and saved variables](logic-and-variables) for scopes and defaults.",
          },
        ],
      },
      {
        id: "build-the-loop",
        heading: "How the XP and /rank loop works",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Gate XP claims with a cooldown",
                text: "Inside [[trigger:when /… is used]] (`/claim-xp`), wrap the reward in [[flow:cooldown … of this run for … seconds]] scoped to the member so they only earn XP once per interval.",
              },
              {
                title: "Increment XP and check for level-up",
                text: "Use [[variable:add … to … of this run]] to add 15–30 XP, then check with [[logic:if …]] whether [[variable:… of this run]] reached 100.",
              },
              {
                title: "Style the /rank embed card",
                text: "Preview your `/rank` embed layout in the [Embed builder](tools/discord-embed-builder) and attach an [[action:embed titled …]] block inside [[action:reply with a rich message …]].",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Rate-limited XP claim with persistent member variables.",
            blocks: [
              { kind: "trigger", label: "when /… is used", detail: "claim-xp" },
              {
                kind: "flow",
                label: "cooldown … of this run for … seconds",
                detail: "3600s",
                indent: 1,
              },
              { kind: "variable", label: "add … to … of this run", detail: "xp + 20", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "Start from [Levels with commands](templates/command-levels) to stay Free (€0), or pick [Levels & XP](templates/levels) on Starter (€3.99/month) if you want automatic reaction XP and shoutout announcements.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "xp-on-messages",
                question: "Can a Free bot award XP on every chat message?",
                answer: [
                  "No. Listening to every message requires the [[trigger:when a message is posted]] gateway trigger and the Message Content intent, which need Starter (€3.99/month) or higher. On Free, use `/claim-xp` or button check-ins.",
                ],
              },
              {
                id: "rank-card-watermark",
                question: "How do I keep the /rank card clean?",
                answer: [
                  "On Free, rich embed responses carry a “Made with Disblock” footer. Nano (€1.99/month) removes it from every embed your bot sends.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-slash-commands-explained": {
    title: "Discord slash commands explained (options, permissions, HTTP)",
    summary:
      "Learn how Discord slash commands, subcommands, options and permissions work—and why HTTP interactions keep bots online for free.",
    seoTitle: "Discord Slash Commands Explained | Disblock",
    seoDescription:
      "How Discord slash commands work: options, subcommands, ephemeral replies, permissions, and why HTTP interactions run 24/7 on Disblock Free.",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "Discord slash commands are native `/` commands registered with Discord's API that show typed options, autocomplete, and permission checks directly in the client. Because Discord sends each command as a signed HTTPS request to your bot's Interactions Endpoint URL, slash commands require no WebSocket gateway connection and stay online 24/7 on Disblock Free (€0).",
          },
        ],
      },
      {
        id: "anatomy",
        heading: "Anatomy of a slash command",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Command or subcommand trigger",
                text: "Start with [[trigger:when /… is used]] for top-level commands like `/warn`, or [[trigger:when /… group … subcommand … is used]] for grouped actions like `/ticket open`.",
              },
              {
                title: "Typed options and fixed choices",
                text: "Attach [[option:option … text required]] blocks (text, integer, user, channel, role) and [[option:choice … with value …]] so Discord validates input before your bot runs. The [Slash command builder](tools/discord-slash-command-builder) drafts the options and checks Discord's limits.",
              },
              {
                title: "Default permissions and ephemeral replies",
                text: "Restrict who sees the command in Discord, verify permissions with the [Permissions calculator](tools/discord-permissions-calculator), and tick ephemeral on [[action:reply …]] for private feedback.",
              },
            ],
          },
        ],
      },
      {
        id: "http-vs-gateway",
        heading: "Why HTTP interactions matter",
        blocks: [
          {
            type: "p",
            text: "Traditional bots keep a gateway WebSocket open around the clock even when a server is quiet. HTTP interactions invert that model: Discord verifies your Ed25519 signature and pushes each command, button, select menu, or modal submission over HTTPS, expecting an answer within 3 seconds (or an automatic deferred reply).",
          },
          {
            type: "p",
            text: "That is why Disblock Free bots host up to **1,000 DCU a month** (a command or a click uses one) across **50 servers** without ever going to sleep. See [Intents, permissions and HTTP interactions](discord-setup) and [Triggers](triggers) for setup details, or inspect the Free [Moderation Commands](templates/moderation-commands) template to see slash commands with role checks in action.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "command-sync-delay",
                question: "How fast do new slash commands appear in Discord?",
                answer: [
                  "Saving in Disblock registers your commands with Discord immediately. Global commands usually appear in Discord clients within a few seconds to a minute.",
                ],
              },
              {
                id: "three-second-timeout",
                question: "What happens if an HTTP command takes longer than 3 seconds?",
                answer: [
                  "Disblock's runtime returns an automatic deferred acknowledgment after 2.5 seconds when a flow uses a [[flow:wait … seconds]] or external HTTP block, then edits the response once the work finishes.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-bot-hosting-options": {
    title: "Discord bot hosting options compared (2026)",
    summary:
      "Compare self-hosting, VPS, container PaaS, serverless HTTP and managed visual hosting for Discord bots—uptime, limits and true cost.",
    seoTitle: "Discord Bot Hosting Options Compared | Disblock",
    seoDescription:
      "Compare Discord bot hosting options: home PC, VPS, PaaS containers, serverless HTTP, and managed visual platforms like Disblock (€0 Free to Max).",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "The right hosting option depends on whether you write code and whether your bot needs a persistent Discord Gateway connection. Coding your own bot gives maximum flexibility on a VPS or PaaS, while managed visual builders like Disblock handle runtime, security and deployment for you—starting at €0 for HTTP interaction bots that never sleep and €3.99/month per bot for gateway events.",
          },
        ],
      },
      {
        id: "options-table",
        heading: "Five ways to host a Discord bot",
        blocks: [
          {
            type: "table",
            head: ["Hosting model", "Gateway WebSocket", "Ops & maintenance", "Sleep / idle risk"],
            rows: [
              [
                "Home PC / Raspberry Pi",
                "Yes",
                "You manage OS, restarts, power & home network",
                "Offline whenever the machine sleeps or reboots",
              ],
              [
                "Linux VPS",
                "Yes",
                "You manage Node/Python/Rust, process supervisor & security patches",
                "Always on if configured properly",
              ],
              [
                "Container PaaS",
                "Yes",
                "Git deploys & env vars; watch memory/egress billing",
                "Always on on paid tiers; some free tiers sleep",
              ],
              [
                "Managed no-code (BotGhost, checked 15 Dec 2026)",
                "Yes (3 free events)",
                "Zero server ops",
                "Free bots switch off after 7 days without activity ([BotGhost Pricing](https://botghost.com/pricing))",
              ],
              [
                "Managed blocks (Disblock)",
                "Free: HTTP only · Starter+: Gateway",
                "Zero server ops; encrypted token & built-in simulator",
                "Free bots never sleep (HTTP interactions)",
              ],
            ],
          },
        ],
      },
      {
        id: "disblock-pricing-model",
        heading: "How Disblock prices hosting transparently",
        blocks: [
          {
            type: "p",
            text: "Instead of charging for gateway idle time on small bots, Disblock separates HTTP interactions from gateway hosting. Every account gets up to **3 Free bots** (€0, 1,000 DCU a month, one per command or click, 50 servers, 5 saved variables, 7-day history). When one bot needs gateway events, scheduled tasks, or a custom status, you upgrade only that bot to **Starter (€3.99/month or €40/year)** for 10,000 DCU a month and 250 servers.",
          },
          {
            type: "p",
            text: "Busiest communities can step up per bot to **Pro (€7.99/month or €80/year, 25,000 DCU a month)**, **Ultra (€15.99/month or €160/year, 60,000 DCU a month)** or **Max (€31.99/month or €320/year, 150,000 DCU a month)**. Optional prepaid credits (**€5, €10, €20** top-ups; **€0.50 per 1,000 extra DCU**) prevent surprise bills. Check the full breakdown on [Disblock pricing](pricing), [Plans, limits and billing](plans-and-billing), and [Disblock vs BotGhost](compare/botghost).",
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "surprise-bills",
                question: "Can a traffic spike create a surprise bill on Disblock?",
                answer: [
                  "No. Disblock never bills overages after the fact. If a bot reaches its monthly DCU and your account has no prepaid credits, it simply pauses until the next month.",
                ],
              },
              {
                id: "migrate-away",
                question: "Can I take my Discord bot elsewhere later?",
                answer: [
                  "Yes. You create and own the Discord application in the Developer Portal, so you can reset its token and point it to your own server whenever you want.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "botghost-alternatives": {
    title: "Best BotGhost alternatives for Discord bots (2026)",
    summary:
      "Compare BotGhost alternatives: Disblock for visual blocks that never sleep on Free, or self-coded bots in discord.js and discord.py.",
    seoTitle: "BotGhost Alternatives for Discord Bots | Disblock",
    seoDescription:
      "Looking for a BotGhost alternative? Compare Disblock (€0 never-sleep Free, €3.99/mo Starter) and self-hosted code libraries with dated BotGhost facts.",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "If you want a visual builder without BotGhost's 7-day inactivity shutdown or 5-server Free cap, **Disblock** is the closest direct alternative: up to 3 Free bots (€0) stay online permanently on HTTP interactions across 50 servers, and Starter costs €3.99/month per bot—less than BotGhost Premium ($12.50/month, checked 15 December 2026). If you already write JavaScript or Python, coding with `discord.js` or `discord.py` gives full control in exchange for managing your own server.",
          },
        ],
      },
      {
        id: "comparison",
        heading: "Disblock vs. BotGhost at a glance",
        blocks: [
          {
            type: "p",
            text: "BotGhost figures below were checked on **15 December 2026** on [BotGhost Pricing](https://botghost.com/pricing). See our dedicated [Disblock vs BotGhost](compare/botghost) page for the full table.",
          },
          {
            type: "table",
            head: ["Feature", "Disblock", "BotGhost (checked 15 Dec 2026)"],
            rows: [
              ["Free bots per account", "3 Free bots", "1 bot online at a time"],
              ["Servers per Free bot", "50 servers", "5 servers"],
              [
                "Idle Free bot",
                "Never sleeps (HTTP interactions)",
                "Switches off after 7 days inactive",
              ],
              [
                "Single-bot paid plan",
                "Starter: €3.99/month or €40/year",
                "Premium: $12.50/month or $75/year",
              ],
              [
                "All-bots plan",
                "None (priced per bot)",
                "Premium every bot: $25/month or $150/year",
              ],
              [
                "Version history",
                "Included on every plan (10 on Free, 50 on Pro, all on Ultra/Max)",
                "30 days with Priority Hosting add-on ($15/month)",
              ],
            ],
          },
        ],
      },
      {
        id: "honest-tradeoffs",
        heading: "When to pick Disblock vs. BotGhost vs. custom code",
        blocks: [
          {
            type: "list",
            items: [
              "**Pick Disblock** when you want Free bots that never go offline, no cap on how many slash commands or buttons a Free bot holds (start with [Role Menu](templates/role-menu) or [Levels with commands](templates/command-levels)), a built-in simulator, version history, and lower single-bot pricing (€3.99/month Starter, details on [Pricing](pricing) and [Plans, limits and billing](plans-and-billing)).",
              "**Pick BotGhost** when you specifically need free event triggers (up to 3 at once), one flat subscription across many bots ($25/month), or built-in music modules ([BotGhost Pricing](https://botghost.com/pricing), checked 15 Dec 2026).",
              "**Pick custom code (`discord.js`, `discord.py`, `serenity`)** when you need custom databases, audio streaming, or bespoke integrations and are comfortable deploying and maintaining your own runtime.",
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Free trigger scope on Disblock",
            text: "Disblock Free bots run slash commands, context menus, buttons, select menus and modals—not gateway events like [[trigger:when a member joins]] or [[trigger:when a message contains …]]. Upgrading a bot to Starter (€3.99/month) unlocks gateway events and scheduled tasks.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "test-before-upgrading",
                question: "Can I test my bot before paying for Starter?",
                answer: [
                  "Yes. Every Disblock account can build and test flows in the built-in simulator without a card, and run up to 3 Free bots in up to 50 servers each.",
                ],
              },
              {
                id: "disblock-credits",
                question: "What if a bot exceeds 1,000 or 25,000 DCU a month?",
                answer: [
                  "You can buy prepaid credits (€5, €10 or €20 top-ups) shared across your account at €0.50 per 1,000 extra DCU, or move the bot up to Ultra (€15.99/month) or Max (€31.99/month).",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-moderation-bot-setup": {
    title: "How to set up a Discord moderation bot safely",
    summary:
      "Configure role-gated /warn, /mute and /kick commands on Free, or add keyword auto-moderation and Discord AutoMod rules on Starter.",
    seoTitle: "Discord Moderation Bot Setup Guide | Disblock",
    seoDescription:
      "Set up a safe Discord moderation bot: role-gated /warn, /mute and /kick on Free, plus keyword filtering and AutoMod shields on Starter.",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "A safe Discord moderation bot checks moderator roles and Discord permissions before acting, then writes every action to a private audit log channel. In Disblock, [Moderation Commands](templates/moderation-commands) gives you `/warn`, `/mute` and `/kick` on the Free plan (€0), while [Moderation](templates/moderation) and [AutoMod & Voice Shield](templates/automod-shield) add automatic message scanning and Discord AutoMod rules on Starter (€3.99/month).",
          },
        ],
      },
      {
        id: "permissions-and-templates",
        heading: "Permissions and Free vs. Starter templates",
        blocks: [
          {
            type: "p",
            text: "Never grant `Administrator` if your bot only moderates chat. Compute the exact permissions your bot needs—such as `Moderate Members`, `Kick Members`, `Ban Members` and `Manage Messages`—in the [Permissions calculator](tools/discord-permissions-calculator), and verify your role hierarchy in [Intents, permissions and HTTP interactions](discord-setup).",
          },
          {
            type: "table",
            head: ["Template", "Plan", "Capabilities"],
            rows: [
              [
                "[Moderation Commands](templates/moderation-commands)",
                "Free (€0)",
                "Role-gated `/warn`, `/mute` (10m) and `/kick` slash commands with mod-log embeds.",
              ],
              [
                "[Moderation](templates/moderation)",
                "Starter (€3.99/month)",
                "Adds automatic keyword deletion via [[trigger:when a message contains …]] (requires Message Content intent).",
              ],
              [
                "[AutoMod & Voice Shield](templates/automod-shield)",
                "Starter (€3.99/month)",
                "Creates native Discord AutoMod rules and logs [[trigger:when AutoMod acts (rule ID …)]], plus voice disconnects.",
              ],
            ],
          },
        ],
      },
      {
        id: "setup-steps",
        heading: "Configure your moderation flow",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Guard every command with role and permission checks",
                text: "Inside [[trigger:when /… is used]], check [[logic:the member has role …]] (or [[logic:the member can Manage Messages]]) before running [[action:time out member … for … minutes]], [[action:kick member …]] or [[action:ban member …]].",
              },
              {
                title: "Send an embed to your mod-log channel",
                text: "Use [[action:send a rich message …]] with an [[action:embed titled …]] block recording the moderator, target member and reason.",
              },
              {
                title: "Add Starter auto-moderation if needed",
                text: "On Starter (€3.99/month), deploy native filtering with [[action:create AutoMod rule … blocking words …]], or scan messages directly with [[trigger:when a message contains …]], [[action:delete the message that started this]] and [[action:send a private message to …]].",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Role-gated /mute command with mod-log embed.",
            blocks: [
              { kind: "trigger", label: "when /… is used", detail: "mute" },
              { kind: "logic", label: "the member has role …", detail: "@Moderator", indent: 1 },
              { kind: "action", label: "time out member … for … minutes", detail: "10", indent: 1 },
            ],
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "why-cant-kick",
                question: "Why can't the bot mute or kick a certain member?",
                answer: [
                  "Discord refuses moderation actions against the server owner or any member whose highest role sits above or equal to the bot's highest role.",
                ],
              },
              {
                id: "automod-vs-message-create",
                question: "Should I use Discord AutoMod rules or message triggers?",
                answer: [
                  "Native Discord AutoMod rules block keywords instantly at Discord's edge without needing the Message Content intent, and only notify your bot when a rule triggers.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-ticket-bot-setup": {
    title: "How to set up a Discord ticket bot for free",
    summary:
      "Build a Discord support ticket bot on Disblock Free (€0): either a staff queue panel or private per-ticket channels.",
    seoTitle: "Discord Ticket Bot Setup (Free) | Disblock",
    seoDescription:
      "Set up a free Discord ticket bot with Disblock: interactive category menus, Claim and Close buttons, or private ticket channels on the Free plan.",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "A Discord ticket bot works entirely through slash commands, select menus, buttons and modals—so it runs on Disblock's Free plan (€0) and never goes to sleep. Pick [Support Tickets](templates/tickets) for a clean staff queue with Claim and Close buttons, or [Dynamic Tickets (Auto-Channel)](templates/dynamic-tickets) to spawn a private channel per request.",
          },
        ],
      },
      {
        id: "two-ticket-workflows",
        heading: "Queue cards vs. private ticket channels",
        blocks: [
          {
            type: "table",
            head: ["Template", "Plan", "How tickets are handled"],
            rows: [
              [
                "[Support Tickets](templates/tickets)",
                "Free (€0)",
                "`/ticket-panel` posts a category menu; new requests appear as numbered cards (`{server:ticket_count}`) in a staff channel with Claim and Close buttons.",
              ],
              [
                "[Dynamic Tickets (Auto-Channel)](templates/dynamic-tickets)",
                "Free (€0)",
                "`/ticket` creates a private channel restricted to the requester and staff, with a one-click Close button that deletes the channel.",
              ],
            ],
          },
        ],
      },
      {
        id: "setup-steps",
        heading: "Build your ticket flow in four steps",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Post the panel or /ticket command",
                text: "Use [[trigger:when /… is used]] to send a message with a [[action:choice menu ID … hint …]] (or button) so members start a request cleanly. The [Components builder](tools/discord-components-builder) previews the menu and its buttons.",
              },
              {
                title: "Collect details or create a private channel",
                text: "Optionally open a popup form with [[action:open form … titled …]] and [[trigger:when form … is submitted]], or spawn a channel with [[action:create text channel … in category … topic … slowmode … seconds]]. Make it private with [[action:in channel … for role … allow view & send]]: first for a role your bot has, then deny view to `{server.id}`, the ID of the `@everyone` role, and allow the member and your staff role.",
              },
              {
                title: "Wire Claim and Close buttons",
                text: "Handle clicks via [[trigger:when button … is clicked]], verify [[logic:the member has role …]] for your staff role, and update cards with [[action:change the clicked message to …]] or close channels with [[action:delete channel … reason …]].",
              },
              {
                title: "Check bot permissions and save",
                text: "Make sure the bot has `Manage Channels` and `Manage Roles` if using dynamic channels, then save and test in the simulator. See [triggers](triggers) for modal and component details.",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Private ticket channel creation with role permissions.",
            blocks: [
              { kind: "trigger", label: "when /… is used", detail: "ticket" },
              {
                kind: "action",
                label: "create text channel … in category … topic … slowmode … seconds",
                detail: "ticket-{user.name}",
                indent: 1,
              },
              {
                kind: "action",
                label: "in channel … for role … allow view & send",
                detail: "@Your bot",
                indent: 1,
              },
              {
                kind: "action",
                label: "in channel … for role … deny view (hide)",
                detail: "{server.id}",
                indent: 1,
              },
              {
                kind: "action",
                label: "in channel … for member … allow view & send",
                detail: "{user.id}",
                indent: 1,
              },
              {
                kind: "action",
                label: "in channel … for role … allow view & send",
                detail: "@Staff",
                indent: 1,
              },
            ],
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "tickets-on-free",
                question: "How many tickets can a Free bot handle per month?",
                answer: [
                  "A Free bot includes 1,000 DCU a month—each command, menu selection, or button click uses one. If you grow past 1,000, add €5 prepaid credits (€0.50 per 1,000 DCU) or upgrade that bot to Nano (€1.99/month, 5,000 DCU).",
                ],
              },
              {
                id: "are-tickets-private",
                question: "Who can see a ticket channel?",
                answer: [
                  "With Dynamic Tickets, the member who opened it, your staff role, the bot and the server's administrators. The template hides the channel from `@everyone` itself, so the category is only there to keep tickets together. If that category gives other roles access, they see its tickets too.",
                ],
              },
              {
                id: "who-can-close",
                question: "Can I prevent members from closing another person's ticket?",
                answer: [
                  "Yes. Check [[logic:the member has role …]] inside the Claim and Close [[trigger:when button … is clicked]] handler and answer non-staff clicks with an ephemeral [[action:reply …]].",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "make-a-discord-bot-without-coding": {
    title: "How to make a Discord bot without coding",
    summary:
      "Create a Discord application, assemble a first command from blocks, invite the bot and keep it online for free, without writing code.",
    seoTitle: "How to Make a Discord Bot Without Coding | Disblock",
    seoDescription:
      "Make a Discord bot without coding: create the application, build a slash command from blocks, invite the bot and host it for free, step by step.",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "To make a Discord bot without coding, create an application in the Discord Developer Portal, connect its token to a no-code builder such as Disblock, assemble a command from blocks, save, and invite the bot to your server. Disblock then hosts it: a Free bot (€0) answers slash commands, buttons and menus around the clock, with 1,000 DCU a month (a command or a click uses one).",
          },
        ],
      },
      {
        id: "what-you-need",
        heading: "What you need",
        blocks: [
          {
            type: "list",
            items: [
              "A Discord account, and a server where you have the **Manage Server** permission.",
              "A browser on a computer. There is nothing to install and no server to rent.",
              "An idea of one thing the bot should do. Start with a single command: you can add the rest later.",
            ],
          },
          {
            type: "p",
            text: "The bot is an application of your own, with its name and picture. You stay its owner, whichever tool builds it.",
          },
        ],
      },
      {
        id: "steps",
        heading: "Make the bot in five steps",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Create the Discord application",
                text: "Open the [Discord Developer Portal](https://discord.com/developers/applications), click **New Application** and name it. In its **Bot** page, click **Reset Token** and copy the token.",
              },
              {
                title: "Connect it to Disblock",
                text: "Sign in to Disblock with Discord, click **New bot** and paste the token. Disblock checks it with Discord and encrypts it. Treat a token like a password: never post it in a channel.",
              },
              {
                title: "Build a first command",
                text: "Drag [[trigger:when /… is used]] onto the canvas, name the command `hello`, and snap [[action:reply …]] inside it with the text `Hey {user}, welcome!`.",
              },
              {
                title: "Test, then save",
                text: "Run the command in the simulator to see the reply without opening Discord. Then click **Save**: the command is registered with Discord and the bot is live in a few seconds.",
              },
              {
                title: "Invite the bot",
                text: "In **Settings → Servers**, click **Add to a server**. The link asks only for the permissions your blocks need. Type `/hello` in a channel, and the bot answers.",
              },
            ],
          },
          {
            type: "blocks",
            caption: "The whole program of a first bot: one trigger and one reply.",
            blocks: [
              { kind: "trigger", label: "when /hello is used", detail: "Say hello" },
              { kind: "action", label: "reply", detail: "Hey {user}, welcome!", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "The [getting started guide](getting-started) shows each step in detail. To add bold text, headings or quotes to the reply, try them in the [Text formatting preview](tools/discord-text-formatting).",
          },
        ],
      },
      {
        id: "what-to-build",
        heading: "What to build next",
        blocks: [
          {
            type: "p",
            text: "A template is quicker than an empty canvas. Each one is a complete bot that you open in the editor and change block by block. These three run on the Free plan:",
          },
          {
            type: "table",
            head: ["You want to", "Template", "What it adds"],
            rows: [
              [
                "Let members choose their roles",
                "[Role Menu](templates/role-menu)",
                "A menu that gives a role, or removes it when picked again",
              ],
              [
                "Answer requests for help",
                "[Support Tickets](templates/tickets)",
                "A topic menu, and numbered cards for your staff",
              ],
              [
                "Reward activity",
                "[Levels with commands](templates/command-levels)",
                "XP once an hour, levels and a `/rank` card",
              ],
            ],
          },
        ],
      },
      {
        id: "limits",
        heading: "What a free no-code bot cannot do",
        blocks: [
          {
            type: "p",
            text: "On Disblock, a Free bot answers **interactions**: slash commands, context menus, buttons, select menus and forms. It does not react to **events**, such as a member who joins, a message or a reaction, and it runs no scheduled task. Those need Starter, Pro, Ultra or Max, from €3.99 a month per bot: see [Pricing](pricing) and [Plans, limits and billing](plans-and-billing).",
          },
          {
            type: "p",
            text: "Code remains the better choice for streaming audio, using a database of your own or relying on a specific library. For commands, roles, tickets, levels and moderation, blocks do the same work.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "really-free",
                question: "Can I make a Discord bot for free?",
                answer: [
                  "Yes. Creating the application on Discord costs nothing, and Disblock hosts up to 3 Free bots per account, with 1,000 DCU a month each (a command or a click uses one). A Free bot shows a small “Made with Disblock” mention.",
                ],
              },
              {
                id: "stay-online",
                question: "Does my computer have to stay on?",
                answer: [
                  "No. Disblock hosts the bot, so it answers when your computer is off. A bot you code yourself has to run somewhere: on your computer, or on a server you maintain.",
                ],
              },
              {
                id: "on-a-phone",
                question: "Can I do it on a phone?",
                answer: [
                  "You can open Disblock on a phone, but dragging blocks is much easier with a mouse and a larger screen. Build on a computer, then test the bot from the Discord app.",
                ],
              },
              {
                id: "bot-not-answering",
                question: "Why does my bot not answer?",
                answer: [
                  "Check that you clicked **Save**, that the bot is in the server and that it can see the channel. If the command does not appear, reload Discord. The [troubleshooting guide](troubleshooting) covers the other causes.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "scratch-blocks-discord-bot": {
    title: "Make a Discord bot with Scratch-style blocks",
    summary:
      "Scratch itself cannot run a Discord bot. Two block editors can build one: Scratch For Discord, which exports code, and Disblock, which hosts the bot.",
    seoTitle: "Discord Bot With Scratch Blocks: 2 Options | Disblock",
    seoDescription:
      "Can you make a Discord bot with Scratch? Not with Scratch itself. Compare two block editors: Scratch For Discord, open source, and Disblock, hosted.",
    sections: [
      {
        id: "quick-answer",
        heading: "Short answer",
        blocks: [
          {
            type: "p",
            text: "Scratch cannot make a Discord bot: its projects run in a web page and have no Discord blocks. Two editors use the same way of snapping blocks together. **Scratch For Discord** is free and open source, and gives you a Node.js project that you run yourself. **Disblock** hosts the bot for you, from €0. Pick the first to learn how code works, the second to have a bot that stays online.",
          },
        ],
      },
      {
        id: "comparison",
        heading: "Scratch For Discord and Disblock compared",
        blocks: [
          {
            type: "p",
            text: "The facts about Scratch For Discord come from [its public repository](https://github.com/Androz2091/scratch-for-discord), checked on **27 December 2026**. We make Disblock, so judge for yourself: both can be tried for free.",
          },
          {
            type: "table",
            head: ["", "Scratch For Discord", "Disblock"],
            rows: [
              ["Price", "Free, MIT licence", "Free plan at €0; Nano from €1.99 a month per bot"],
              [
                "Where the bot runs",
                "Where you run it: your computer or a server you manage",
                "Hosted by Disblock, around the clock",
              ],
              [
                "What you get",
                "A Node.js project using discord.js, to read and edit",
                "A program made of blocks, which you can export as a file",
              ],
              [
                "Bot token",
                "Written in a “Connect to Discord with token” block",
                "Entered once in the bot's settings, then encrypted",
              ],
              [
                "Privileged intents",
                "Server Members and Message Content, for every bot",
                "Only those your blocks need",
              ],
              [
                "Events, such as a member joining",
                "Included",
                "With Starter, Pro, Ultra or Max, from €3.99 a month per bot",
              ],
            ],
          },
        ],
      },
      {
        id: "how-blocks-work",
        heading: "How blocks become a bot",
        blocks: [
          {
            type: "p",
            text: "If you know Scratch, you know the idea. In Scratch, “when flag clicked” starts a stack of blocks. In a Discord bot, a trigger such as [[trigger:when /… is used]] or [[trigger:when button … is clicked]] starts it, and the blocks inside run from top to bottom.",
          },
          {
            type: "table",
            head: ["In Scratch", "In Disblock", "In your server"],
            rows: [
              ["when flag clicked", "when /… is used", "Someone runs a command"],
              ["say Hello!", "reply", "The bot answers in the channel"],
              ["if … then … else", "if / otherwise", "The bot checks a role or a number"],
              ["variables", "member and server variables", "The bot remembers points or a counter"],
            ],
          },
          {
            type: "blocks",
            caption: "A first stack: a command, and its answer.",
            blocks: [
              { kind: "trigger", label: "when /hello is used", detail: "Say hello" },
              { kind: "action", label: "reply", detail: "Hey {user}, welcome!", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "The [tour of the block editor](block-editor) shows the palette, the search and the shortcuts, and [logic and variables](logic-and-variables) explains conditions, loops and saved values.",
          },
        ],
      },
      {
        id: "learn-by-example",
        heading: "Learn from a finished bot",
        blocks: [
          {
            type: "p",
            text: "Taking a working bot apart is the fastest way to learn. [Loops, Lists & Tiered Logic](templates/logic-flow-toolkit) uses every logic block in two short commands, and [Daily Loot](templates/daily-bag-quest) builds a small game with a cooldown and an inventory. Open one, run it in the simulator and change a block to see what happens.",
          },
          {
            type: "callout",
            tone: "note",
            title: "For a class or a coding club",
            text: "Discord requires its members to be at least 13, and older in some countries. The simulator runs without a Discord server, but signing in to Disblock uses a Discord account.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Frequently asked questions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "scratch-extension",
                question: "Is there a Discord extension for Scratch?",
                answer: [
                  "Scratch's own extension list has none. Scratch For Discord is a separate editor inspired by Scratch, and not a part of it.",
                ],
              },
              {
                id: "import-scratch",
                question: "Can I import a Scratch project into Disblock?",
                answer: [
                  "No. A Scratch project moves sprites on a stage, and a bot answers people in a chat: their blocks have nothing in common but their shape.",
                ],
              },
              {
                id: "is-it-free",
                question: "Is a block-based Discord bot free to run?",
                answer: [
                  "With Disblock, yes, for commands, buttons and menus: up to 3 Free bots per account, with 1,000 DCU a month each (a command or a click uses one). With Scratch For Discord, the editor is free, and you provide the computer or the server the bot runs on.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};
