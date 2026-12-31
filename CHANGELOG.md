# Changelog

The [release guide](docs/releases.md) explains how to prepare a version.
The [published releases](https://github.com/shaynlink/disblock/releases)
record which versions passed production checks.

## [Unreleased]

### Added

- Two new plans sit between Free and Pro. Nano (€1.99 a month or €20 a year)
  gives a bot 5,000 DCU a month, 100 servers and 25 saved variables, without
  the “Made with Disblock” footer. Starter (€3.99 a month or €40 a year) adds
  Gateway events, scheduled tasks and a custom status, with 10,000 DCU a month,
  250 servers, 100 saved variables and 14 days of history.
- Each bot has an Analytics page: runs, failures and durations over up to 90
  days compared with the period before, busiest triggers, most frequent errors,
  slowest actions and the bot's counters, within the history its plan keeps.
- Its log shows what the log, trace and duration blocks write, next to failed
  runs. Each run has a trace of its actions with their durations and the one
  that failed, recorded from this version on. Monitoring shows the connection,
  the last run and failure, waiting tasks and deployments.
- A Cloud page on each bot, for its images: import, find, rename and delete
  them, and pick them in the image fields of the blocks, the Embed Builder and
  the image editor. They are reduced to 2048 pixels and encoded in WebP by the browser
  (JPEG or PNG where it cannot), then uploaded straight to private storage
  (Cloudflare R2) with a signed URL valid for minutes. The server checks their
  real type, weight and dimensions, refuses SVG and removes their metadata; a
  file a bot imports twice is stored once. Bots send them as files with their
  messages, and only their own. Deleting an image tells whether the bot shows
  it. Each bot has the space of its plan: 20 MB (Free), 100 MB (Nano), 500 MB
  (Starter), 5 GB (Pro), 20 GB (Ultra) or 50 GB (Max). The account export links
  to them, and deleting the bot or the account erases them (`media`,
  `media_deletions`, `R2_*` settings).
- An admin can set the plan of a bot without a payment, up or down, from the
  account's page in the admin app, and give it back its subscription's plan.
  Each change is in the audit log. The bot's Plan & usage page says that the
  Disblock team set the plan (`bot_plan_overrides`).

### Changed

- Pro, Ultra and Max have new prices and limits. Pro is €7.99 a month or €80 a
  year for 25,000 DCU and 1,000 servers. Ultra is €15.99 a month or €160 a year
  for 60,000 DCU and 5,000 servers. Max is €31.99 a month or €320 a year for
  150,000 DCU and 25,000 servers. Saved variables stay unlimited on all three.
- Plans, credits and usage now count DCU (Disblock Compute Units) instead of
  runs. A run still costs 1 DCU, whatever it does, but each image it draws above
  500,000 pixels, such as 1280 × 720, adds 1, and each above 2 million adds 2.
  Welcome cards of 1024 × 400 add nothing. The image editor shows what each size
  costs. The activity log and the analytics still count runs.
- Event triggers, scheduled tasks and a custom status now start at Starter
  instead of Pro.
- A referral earns its €5 of credits when the person you invited subscribes to
  Pro, Ultra or Max.

### Fixed

- The Free plan card always shows how many free bots an account can have. In 29
  languages, the pricing page could show `{freeBots}` instead of the number.
- After you cancel a subscription in the billing portal, the bot's Plan & usage
  page says that its plan ends with the paid period. It showed the plan as
  active, without a word about the cancellation.
- The daily backup of the production database works: it had never succeeded.
  Encrypted backups are stored in Cloudflare R2, where they cannot be deleted or
  overwritten for 35 days, and for a year for the first one of each month. The
  restore drill checks what it restores, then erases it.

- Each bot has a Servers page that lists every Discord server it is in, with
  member and online counts, search and sorting. Open a server to see its owner,
  creation date, the day the bot joined, channels, roles and boosts.
- A server's card also shows the bot's roles and permissions there, warns when
  a permission the program needs may be missing, and counts the bot's runs in
  that server: total, failures, average duration, last run and top triggers.
  Runs are counted per server from this version on.

<!-- releases:start -->

## [0.3.1]

### Custom status for command-only paid bots

Paid bots that only use commands now connect to Discord’s gateway to show the status and activity you choose.

- A bot on a paid plan with only commands now connects to Discord’s gateway to show the custom status and activity chosen by its owner, and disconnects once cleared.
- The bot’s status and activity also stay up to date when Discord starts or resumes a gateway session.

## [0.3.0]

### 31 languages, an image editor and bilingual errors

Use Disblock in every language Discord offers, design images right in the editor and read server errors in English or French.

- Disblock now speaks all 31 languages Discord offers across the dashboard, editor, blocks, templates, public site, docs, blog and free tools. Release notes, the changelog feed and the admin panel stay in English and French.
- Switching languages on a public page now waits for the selected language instead of flashing English, and the landing demo and tool samples follow your choice.
- Create images in the new image editor and send them with a dedicated block.
- Server errors are now returned in English and French and kept in the history, and Disblock replies on Discord in the person’s language.
- Fixes for blocks nested inside switches and try/catch blocks, API and assistant programs that use images, and horizontal overflow on phones in longer languages.

## [0.2.0]

### RSS and Atom alerts for Discord

Use eight new blocks to announce new posts in Discord, manage WebSub subscriptions and convert XML to and from objects.

- With Pro, connect a public RSS or Atom feed to a new item event. The bot skips existing posts and can send each new title and link to a Discord channel.
- Pause and resume a subscription from a flow. When you resume, the bot skips posts published during the pause.
- Receive signed WebSub notifications from compatible hubs. The bot also checks the feed every minute. A separate block lets you notify a hub when you publish.
- Read a feed on demand and send the result to a custom event, or parse RSS and Atom directly from XML. Try the new item event in the simulator with sample XML.
- Convert XML to an object and back while keeping attributes and the order of text and child elements.

## [0.1.0]

### Temporary voice channels and moderation warnings

Let members open their own voice channels, track warnings and ask for confirmation before a command runs.

- Choose a lobby in the Temporary Voice Channels template. When a member joins it, the bot moves them to a new channel and deletes it when everyone leaves.
- Use the Moderation template to record warnings with /warn, review them with /warnings and remove one with /unwarn. A third warning triggers a timeout.
- Ask the person who ran a command to confirm or cancel it. Only that person can answer, and the buttons expire after 15 minutes.
- Open the bell on the site or in your workspace to read the latest release notes.
- Subscribe to the release notes RSS feed in English or French to follow product updates separately from blog guides.

<!-- releases:end -->

## V1 development history

Detailed changes recorded before the first versioned deployment.

### Added

- "Create temporary voice channel": a member who joins the channel you chose gets a
  voice channel of their own, with a name, a category and a limit of members. It is
  deleted once nobody is in it. None is left behind when the bot stops, even in the
  middle of a creation: the bot deletes the empty ones within a minute of its return.
  If the member cannot be moved, the channel is deleted at once. Up to 50 at a time
  per server.
- A "Temporary Voice Channels" template.
- Voice triggers: when a member joins, leaves or switches voice channel, for one
  channel or any. Muting or turning a camera on does not run them, even for a
  member who was in voice before the bot restarted. With a channel, joining and
  leaving also count members who come from or go to another channel.
  `{voice.previous_channel}` is the channel they come from. "When a member's voice
  state changes" is unchanged.
- Warnings of members: blocks to warn a member with a reason, count their
  warnings, list them, and erase one or all of them. "At the third warning, time
  out" works in a single flow, and two moderators who warn the same member at
  once are both counted. Up to 100 warnings per member and server, on every plan,
  and they do not count as saved variables. The simulator keeps them between runs.
- The Moderation templates save the warnings: `/warn` times the member out at the
  third one, `/warnings` lists them and `/unwarn` erases one.
- The account export includes the warnings given through each bot, and the
  privacy policy mentions them.
- "Ask to confirm" shows a question with two buttons and runs the actions under
  the one clicked, with the options, the target and the variables of the command.
  Only the person who ran it can answer, once, within 15 minutes, even if the bot
  restarted in between. If the command changed since, the bot asks to run it
  again. The answer is a run of its own.
- "Show the list in pages" replies with up to 25 items per page and buttons to
  turn them, for 15 minutes and for the person who ran the command. Turning a
  page runs nothing, so it does not count as an execution; it has its own limit
  per minute. The simulator answers questions and turns pages.
- Component IDs that start with `disblock:` are reserved for these buttons.
- Each free Discord tool links to the tools that go with it, and the
  documentation and the blog lead to the text formatting preview, the components
  builder and the slash command builder.
- The text formatting page explains quote blocks and code blocks, and what
  Discord's Markdown leaves out.
- `LEGAL_EMAIL`, an optional public contact address: shown in the legal notice,
  the privacy policy and the help center, and written in
  `/.well-known/security.txt`. The webhook host sends requests for that file to
  the site's.
- `llms.txt` says how assistants and programs reach an account's bots (MCP
  server, API, skills), and what each plan includes. `llms-full.txt` also holds
  the site's common questions, the comparison with BotGhost, and what each
  template does, asks for and can become.
- Template pages explain how each template works, what to change and what to
  know, in English and French, where the French pages used to show English text.
- Two guides on the blog: making a Discord bot without coding, and making one
  with Scratch-style blocks.
- The home page, `llms.txt` and the structured data say what Disblock is, and
  that it is not the older bot of the same name, closed in July 2025.
- A production deployment tells IndexNow which public pages changed.
- AI assistants can read and find Disblock without crawling it: every public
  page is also served as Markdown to those that ask for it, `/.well-known/search`
  answers with the best passages of the site, and an API catalog, an AI catalog,
  an MCP server card, the plugin's skills and `/auth.md` say what exists and how
  to get access. The assistant of a browser with WebMCP gets tools to search the
  site and read its pages.
- A monthly credit cap per bot, on its Billing page: past it, the bot stops
  until next month even if the account has credits left, so one looping or
  raided bot cannot empty the credits of the others. The Activity log tells a
  spent cap from a spent plan. No bot has a cap until its owner sets one.
- The official Discord server is one click away everywhere: in the headers and
  menus of the public pages, their footers, the landing's questions, the blog
  and the end of each of its posts, the docs, the help center, the app's sidebar
  and the waiting list notice. The links read the invite from
  `VITE_SUPPORT_DISCORD_URL` and stay hidden without it.
- Free bots show "Made by Disblock", with a link, at the end of their Discord
  bio, after the owner's own text, which is never cut, and as their status when
  they hold a gateway session. It is checked every hour; upgrading the bot or
  removing it from Disblock gives the owner's bio back. The terms (§5) and the
  help articles say so.
- A command option can compute its suggestions: the "when someone types in an
  option" trigger and the "suggest the choices" block offer up to 25 choices from
  a list, such as the items of a shop saved in a server variable. The trigger
  reads the typed text, the other options and saved variables, with no action and
  no change to a saved variable. It works on every plan, over the gateway and
  HTTP, and does not count as an execution: it has its own limit per minute. The
  simulator shows what would be suggested.
- A "when a run fails" trigger, one per bot and on every plan, runs once after
  another trigger's actions fail: a block that cannot go on, or an action Discord
  refuses. `{error.message}` and `{error.trigger}` say what happened, and the
  user, channel and server are those of the failed run. Its reply replaces
  "Something went wrong". It counts as an execution, and its own failure does not
  run it again.
- Six layout blocks (Discord's Components V2): text, section with an image or a
  button, image, gallery, separator and coloured container, which also groups
  buttons and menus. They work in replies, follow-ups, edits, channel messages
  and webhooks, over the gateway and HTTP. The editor and the server refuse an
  embed or a poll in the same message, and check Discord's limits (40 components
  and 4,000 characters). The preview and the simulator draw them, and Free bots
  add "Made with Disblock" as a small last line.
- A calendar trigger (Pro) runs at a local time every day, on some days of the
  week or on one day of the month, in the time zone of your choice. It follows
  daylight-saving changes: a time that does not exist runs at the first one that
  does, a time that happens twice runs once, and day 31 is the last day of shorter
  months. A run missed for less than an hour is caught up once.
- A "while" block repeats actions while a condition is true, for 25 turns at
  most. The run fails when the condition is still true after the last one, and
  the editor warns when nothing in the loop can change it.
- A run is limited to 10,000 units of work: one per block it runs, and one per
  kilobyte it stores in variables. Nested loops, custom events and lists added
  to themselves could occupy the runtime for minutes or fill its memory. "Try /
  catch" does not catch this limit, and the simulator applies it too.
- API access, step 1: Disblock is now an OAuth 2.1 server for other
  applications (`crates/server/src/oauth`), with PKCE, one-hour access tokens
  and rotating refresh tokens. Applications identify themselves by a metadata
  document or register themselves. The account chooses the permissions and the
  bots it gives on `/oauth/authorize`; "Deploy to production" is never ticked
  in advance.
- **Account → API and applications** lists the connected applications and
  personal tokens for scripts, and revokes either at once. The account export
  includes them, without the tokens.
- The first routes of the public API, `GET /api/v1/me` and `GET /api/v1/bots`,
  open to these tokens only, never to the session cookie.
- API access, step 2: the public API reads a bot, its versions, the program
  online, its runs and its usage, and checks a program without saving it.
  Requests are limited per account by its best plan: 60 a minute in Free, 120
  in Pro, 300 in Ultra and 600 in Max.
- The `disblock` command (`crates/cli`) signs in through the browser or with a
  personal token, reads bots and programs, follows runs, and checks a program
  in CI with an exit code. See [docs/api-access.md](docs/api-access.md).
- API access, step 3: an MCP server at `/mcp` lets Claude Code, Codex, ChatGPT
  and other assistants read bots, programs and runs, look up the program format
  and check a program. It signs in through the same consent page, keeps no
  session, and changes nothing. The `disblock` plugin (`plugins/disblock`) adds
  the server and three skills to Claude Code and Codex, and **Account → API and
  applications** shows how to connect. See
  [docs/api-access.md](docs/api-access.md#mcp-server).
- API access, step 4: the public API, the `disblock` command (`push`, `deploy`,
  `promote`) and the MCP server (`save_version`, `deploy_to_test`,
  `deploy_to_production`) save programs and put them online. Saving never
  deploys, and is refused when someone saved a version in the meantime.
  Production is a permission of its own, never ticked in advance.
- API access, step 5: outgoing webhooks tell your own server about
  deployments, failed runs gathered every 5 minutes, a refused token, the run
  limit and a suspension. Requests are signed in the Standard Webhooks format,
  retried for a day and a half, and can be sent again. They are managed in
  **Settings → Outgoing webhooks**, `/api/v1/bots/{id}/webhooks` and
  `disblock webhooks`; assistants can read and replay deliveries. See
  [docs/api-access.md](docs/api-access.md#outgoing-webhooks).
- API access, step 6: the editor offers tools to the assistant of the browser
  through WebMCP (`web/src/webmcp`): read the blocks on screen, look up the
  program format, change the blocks, simulate a trigger and show it. The user
  sees each change, undoes it in one step, and is the only one who can save.
  Chrome needs a flag or an origin trial token for now
  (`VITE_WEBMCP_TRIAL_TOKEN`). See
  [docs/api-access.md](docs/api-access.md#in-the-browser-webmcp).
- A version saved through the API opens as blocks in the editor, made from its
  program (`web/src/blocks/fromProgram.ts`), with the blocks that did not change
  where they were. The editor says what no block can show, and the history can
  load or restore such a version.
- The editor no longer overwrites a version saved elsewhere since the bot was
  opened: it offers to open it, or to replace it. A draft made from an older
  version is offered instead of being opened.
- Blocks say more of what programs could already do: "switch" takes 1 to 10
  cases with + and −, a follow-up message takes the same content as a reply, and
  timeouts take a unit.
- Production problems reach Slack: a Cloudflare Worker (`alerts/`) checks
  Fly, Sentry, Neon, Postgres and Stripe every five minutes, and posts what
  opens and what is resolved. Better Stack does the same for the site and API.
- Disblock speaks every language Discord does, 31 of them: the dashboard, the
  editor and its blocks, the templates, the errors, the public site, the docs,
  the blog and the tools. The browser's language is picked on a first visit,
  and a menu changes it. Each public page exists in every language, with its
  own address (`/de/pricing`), social card and RSS feed.
- Everything reads in French as well as in English: the templates with their
  commands' descriptions, messages and public pages, the problems the editor
  finds, its dialogs, the simulator and the preview, the texts new blocks start
  with, and the admin. The API sends its errors in both languages (`error` and
  `error_fr`), and the execution history, the status of an environment and its
  deployments keep both (`executions.error_fr`,
  `bot_environments.status_detail_fr`, `bot_deployments.detail_fr`).
- When Disblock itself answers on Discord, for a command that failed, was
  removed or whose bot is paused, it does so in the language of the person's
  Discord.
- A test fails when a text of the dashboard or the admin is written in one
  language only (`web/src/bilingual.test.ts`). On the server, an error without
  its French does not compile.
- An image editor: draw your own images, at the size you choose, with texts,
  pictures, shapes, rings, freehand drawings, layers, gradients, shadows,
  snapping and undo, from scratch or from an example. An image takes arguments,
  used in its texts and in formulas such as `620 * progress(xp, goal)`, which
  can drive any position, size, angle or colour, and whether an element is
  shown. The new "image" block sends it with a message or inside its embed,
  with a slot for each argument; the preview and the simulator draw it with the
  block's values. Images are saved in the lightest format that keeps them
  sharp: lossless WebP, or JPEG for an opaque image too heavy that way. Their
  memory is bounded across every bot until Discord has received them.
- A token Discord refuses is reported: "Invalid token" replaces "Online" in the
  bot list, the overview and the Environments page, with a link to replace it.
  The bot is checked when its pages open, when it starts and every hour
  (`bot_environments.token_rejected_at`).
- The bot selector opens a menu of your bots, with a button to add one, and
  keeps the page you are on.
- Emoji fields list common emojis, found by name in English or French. In
  actions, buttons, menus and polls they also take variables, such as
  `{option.emoji}`.
- Channel types and file types of a command option are ticked in a list. Any
  other extension can be added.
- Mentions, message and channel links, and `:names:` pasted in a field are read
  as the ID or the emoji they stand for.
- Drafts are saved as you edit, in the browser and in Postgres (`bot_drafts`),
  and the editor no longer asks before leaving. A draft found on another
  device or tab is offered instead of being overwritten, the account export
  includes drafts, and saving or discarding deletes them.
- A text editor for messages: Discord formatting, the variables that exist at
  that point of the flow suggested after `{`, with their type and an example,
  and a character count. Short texts typed on a block get the same
  suggestions, and channel, role and member fields list the bot's servers and
  the variables that hold such an ID.
- Variable availability: the editor warns about a variable that is misspelt,
  that the trigger does not provide, or that a later block creates, and marks
  those that can be empty.
- List and object blocks grow and shrink with their own + and − buttons.
- Command translations have their own panel, opened from a command's block or
  from the toolbar, instead of two JSON fields: a main language and the
  languages to translate into, saved with the bot, one row per text, what is
  missing, and Discord's rules checked as you type. Options,
  choices, subcommands and context menu entries can now be translated too.
  Translations written as JSON are moved over when a bot is opened.
- Installation settings for each environment's Discord application: the
  Environments page shows whether it can be installed in servers and by
  users, and switches either one through `PATCH /applications/@me`, keeping
  the install settings of a context it keeps. Before registering commands,
  the runtime checks that the application allows their installation types
  and names the command Discord would refuse. A context the live version
  needs, or the last one, cannot be turned off.
- Servers per command, for each environment: a command stays global, or is
  registered only in chosen servers (up to 25 per environment), where Discord
  updates it instantly and nobody sees it elsewhere. Targets belong to the
  environment, not to a version, so production and test can target different
  servers. Only commands limited to the server context and the server
  installation can target servers, as Discord requires. Every deployment
  overwrites the global list, then each targeted server's list, then empties
  the servers no longer targeted; deleting a bot empties them too. The
  Environments page edits the targets with a picker of the bot's servers or a
  server ID, and deployment records keep the global and per-server bodies.
- Free Discord tools under `/tools` (workstream G1, PR #43), prerendered in
  English and French and usable without signing in: an embed builder with
  live preview, Discord JSON export and import, and "Open in Disblock", which
  adds the message to a bot's editor as a block; a permissions calculator
  with presets and an invite link generator; a timestamp generator for the
  seven `<t:…>` styles; and a Discord Markdown formatting preview. Discord's
  limits are shared between the web app and `crates/program` through
  `crates/program/fixtures/discord_limits.json`.
- Triggers for a message being created, a channel being updated and a role
  being updated (PR #45).
- Encrypted per-bot secrets (PR #45): set from Bot Settings, encrypted like a
  bot token and bound to the bot and the secret's name, never returned once
  saved. `{secret:NAME}` expands only in outbound HTTP headers, bodies and
  Bearer or Basic authentication, immediately before the request is sent.
- Flow blocks (PR #45): `for each` over a list with a bounded number of
  iterations, independent actions run in parallel, retry with exponential
  backoff, a timeout around a safe action, and debounce, which keeps only the
  latest delayed custom event per key.
- Primitive block foundation (PR #19), which takes the editor to 324 blocks:
  - incoming webhooks at `{WEBHOOK_URL}/webhooks/{bot}/{name}`, with optional
    HMAC-SHA256 signatures, payload, header and query placeholders, and a
    custom status or JSON response;
  - custom events with JSON payloads, a trigger at a precise timestamp, and
    durable one-shot tasks scheduled, awaited and cancelled from blocks,
    which survive restarts;
  - atomic storage transactions, mutexes, and per-participant scores with
    leaderboards;
  - run duration and custom metrics, sampling, and a DM to the bot owner;
  - interaction follow-ups and an explicit defer, editing the original
    response, temporary messages, and quoting, copying or forwarding a
    message to another channel;
  - server settings (name, icon, widget, system, rules and public updates
    channels), emojis and stickers, role positions, and updates to roles,
    webhooks, scheduled events and AutoMod rules;
  - more context: user and member age, avatars, tags, bot flags, timeout
    state, message author, embeds and attachments, channel metadata,
    reaction emoji, and the IDs of created resources;
  - HTTP requests with JSON bodies, Bearer and Basic auth, timeouts and retry
    policies; exact decimal math, text sanitisation, Discord length clamps,
    CSV conversion, and `xor`;
  - editor comments and collapsible regions (kept out of the runtime
    program), a library of reusable helpers, value previews, and a cost
    estimate of external calls per flow.
- Editor search, checks and refactoring on LiliaDB (ROADMAP #20–22):
  - Cmd+K searches blocks, snippets, templates, placeholders and help
    articles at once, in the interface's language. Results are grouped: a
    block or snippet is inserted, a template opens, a placeholder is copied,
    an article opens in a new tab. The search finds misspelt names and what
    a query means, in English or French ("when someone joins", "expulser un
    membre"), from word vectors that ship with the editor; no model runs in
    the browser and nothing leaves it.
  - The editor warns about subflows that no trigger runs, even through other
    subflows, and about variables written but never read or read but never
    written. These warnings never block a save.
  - A variable can be renamed everywhere it is used, placeholders included,
    from the outline or a variable block's right-click menu. One undo
    reverts the rename.
  - A variable name typed with accents or apostrophes keeps its letters:
    "Pièces d'or" becomes `pieces_d_or` instead of `pices_dor`.
- Docs & Help (workstream F): a public block reference at `/docs/blocks`,
  generated from the editor's catalog so it covers all 149 blocks. One page
  per palette category, in English and French, with each block drawn as in
  the editor at its own anchor, what it does, whether it needs Pro, and the
  Discord intents and bot permissions it uses. The help center's search finds
  blocks too, also by their French descriptions and by inflected words. The
  sidebar's "Docs & Help" now opens the help center, the block inspector has
  a "Block docs" link to the selected block, and the editor's block dialog
  links each block and its support tab to the docs. Step-by-step articles
  carry `HowTo` and question articles `FAQPage` structured data. The help
  center and footer link to the community Discord and status page once
  `VITE_SUPPORT_DISCORD_URL` and `VITE_STATUS_PAGE_URL` are set.
- Public site, SEO and GEO (workstream E): a `/pricing` page with every limit
  side by side, credits and a billing FAQ; `/templates` and one page per
  template (what it does, what you set up, its plan and Discord intents) with
  "Use this template", which opens the editor on that template after
  sign-in; `/compare/botghost`, with dated and sourced facts. All in English
  and French, prerendered, with JSON-LD per page type (`Offer` per plan,
  `FAQPage`, `HowTo`, `ItemList`, `BreadcrumbList`). The build also writes
  `llms.txt`, `llms-full.txt`, a sitemap with `lastmod`, and an Open Graph
  image per page. The plan grid lives in `plan-grid.json`, checked against
  the server's limits by a test.
- Templates marked Free or Pro (ROADMAP #30), each checked against the Free
  limits by a test, and four Free versions of the popular paid ones: Role
  Menu (a select menu instead of reactions), Levels with commands
  (`/claim-xp` once an hour and `/rank`), Verification Gate (rules with an
  "I accept" button instead of the join event) and Moderation Commands
  (without the keyword filter). On a Free bot past its grace, paid templates
  stay listed but cannot be applied: the dialog offers the Free version and
  "Upgrade this bot". The template dialog is now in English and French.
- Connecting a bot now has a required second step: the dialog shows the
  bot's Interactions Endpoint URL with a link to the application's page in
  the Discord Developer Portal, and only finishes once Discord has verified
  the URL. Bots without a verified URL show "Setup required" on their card
  and a notice on their pages, in English and French.
- Embed footer watermark (workstream D): Free bots add "Made with Disblock",
  with the Disblock icon, under the last embed of each message, unless that
  embed has a footer of its own; plain text is unchanged and
  Pro, Ultra and Max remove it. The editor's preview, simulator and Embed
  Builder show it for Free bots, with a link to remove it, and embed footer
  and author icons now appear in the preview. The pricing, terms (§5) and the
  "Plans, limits and billing" help article mention it, in English and French.
- Cost guards, part 2 (ROADMAP #32): a per-minute run limit for every bot (60
  on Free, 600 on paid plans by default), refused runs logged and answered
  with a notice; a bot over its limit 5 minutes in a row is suspended and its
  owner told why, with a "Resume" button once the loop is fixed. Admins see
  the busiest bots of the last hour and suspend any of them at once with a
  note for the owner (emergency stop).
- Cost guards, part 1 (ROADMAP #32): settings stored in the database and
  changed from a new admin page without a deploy (Free sign-ups open or
  closed, cap on active Free bots, runs per minute for Free and paid bots,
  suspension delay), with every change audited. New accounts join a waiting
  list when sign-ups are closed or the cap is reached; they are let in by
  order of arrival as room frees up, or by an admin, and paying lets them in
  at once. Their bots answer interactions with a "paused" notice meanwhile,
  and the dashboard shows their place in line. Admins are granted with SQL
  only.
- Plans per bot (ROADMAP #29, PR #26): Free, Pro, Ultra and Max, with every
  limit of [the decided grid](docs/v1-blueprint.md#3-decisions-single-source-of-truth)
  enforced by the server: triggers (interactions only on Free), runs per
  month, servers, saved variables, execution history, program versions,
  custom status, and 3 Free bots per account. A refused save points at the
  block that needs a paid plan and offers "Upgrade this bot"; the palette tags
  gateway and schedule blocks "Pro" on Free bots.
- Bots that existed before plans keep their gateway triggers on Free for 30
  days, with the date on the bot's overview.
- A bot in more servers than its plan allows answers commands with a notice
  and ignores events; the server count is refreshed every hour.
- Stripe tiers and prepaid credits (ROADMAP #31, PR #27): Pro, Ultra and Max,
  monthly or yearly; tier changes in the customer portal; €5, €10 and €20
  credit top-ups that buy 1,000 runs for €0.50 once a bot passes its monthly
  runs, never billed after the fact. A rebuilt Billing page per bot and a new
  Account → Credits and usage page.
- HTTP interactions runtime, part 2 (ROADMAP #28): the program's first
  response goes back in the body of Discord's request, so modals open over
  HTTP, ephemeral replies stay ephemeral and instant replies skip
  "thinking…". A program slower than 2.5 seconds gets the defer its first
  reply needs and continues with edits and follow-ups.
- Bots connected before HTTP interactions get their interaction public key
  on startup, without replacing their token.
- Bot settings show "Verified by Discord" once Discord has checked the
  Interactions Endpoint URL, or "Waiting for Discord" until then.
- Tests for the signed interactions endpoint (valid `PING`, tampered body,
  stale timestamp, disabled bot, missing key).
- HTTP interactions runtime, part 1 (ROADMAP #28, PR #21):
  `POST /interactions/{bot_id}` verifies Discord's Ed25519 signature and
  timestamp with the bot application's public key, answers `PING`, builds
  autocomplete choices synchronously, and dispatches commands, components and
  modal submissions to the same interpreter, quota and activity log as the
  gateway.
- The application's interaction public key is stored when a bot is connected
  or its token replaced.
- Bots whose program has no gateway trigger and no scheduled task run without
  a gateway session.
- Bot settings show the bot's Interactions Endpoint URL with a copy button and
  the steps to paste it in the Discord Developer Portal (English and French).
- V1 blueprint ([docs/v1-blueprint.md](docs/v1-blueprint.md)): V1 definition,
  plans and amounts, workstreams A to I, release checklist, and the execution
  status with the remaining work for the HTTP interactions runtime.
- Discord platform v2 capability registry (`discord-capabilities.json`, PR #16).
- Editor browser data kept in LiliaDB WebAssembly (PR #17).
- External HTTPS request blocks with `{http.*}` JSON extraction, enriched block
  inspector, bot presence, token replacement, usage analytics, Discord command
  permissions, English and French interface, and a Playwright e2e suite.

### Changed

- Pages send `Cross-Origin-Opener-Policy: same-origin`, except those an
  application may open in a popup to ask for access.
- Titles and descriptions of the public pages fit in search results: no longer
  than 60 and 160 characters.
- `llms.txt` lists the blog's posts instead of repeating their full text, which
  stays in `llms-full.txt`.
- `robots.txt` carries content signals: search engines may index the public site,
  and AI assistants may cite it and train on it. The API server answers its own
  names, `hooks.disblock.org` included, with a `robots.txt` that disallows
  everything. See [docs/operations.md](docs/operations.md#crawlers).
- The server is three crates: `crates/core` (errors, plans, encryption, credits,
  cost guards and webhook events), `crates/runtime` (what runs the bots) and
  `crates/server` (the routes). Changing a route no longer compiles the runtime.
- The server image is built once, by CI, and staging and production deploy that
  same image: Fly no longer compiles anything, and going back means deploying an
  earlier commit's image. Lints, tests and the release build run side by side.
  See [docs/operations.md](docs/operations.md#server-image).
- Staging is private: Cloudflare Access guards its address, the server refuses
  requests that skip the Worker (`PRIVATE_ORIGIN`), and the machine stops when
  nobody uses it. It is no longer probed every 15 minutes, and
  `pnpm admin staging` wakes it. See
  [docs/operations.md](docs/operations.md#private-staging).
- The server crate is compiled in 16 units instead of one in release builds. The
  remote image builder dropped the single-unit build, so deploys failed.
- A message quoted or forwarded by a bot names its author without the English
  words "said" and "Forwarded from", since bots speak every language.
- Block fields look like what they take: numbers are blue figures in a pill,
  yes/no are switches, colours show themselves, and an empty field says what
  goes in it. Numbers take a decimal comma in French.
- A command option only shows, and only sends, what its type can be limited
  with: bounds for numbers, lengths for texts, channel types for channels and
  file types for attachments.
- Blocks are renamed and sorted into 21 categories, in English and French:
  block names now follow the app's language, like the rest of the interface.
- Values have Scratch-like shapes: round for text, numbers and dates, pointed
  for true or false, square for lists and objects. A slot refuses a value it
  cannot use.
- What a program stores belongs to the environment that ran it (roadmap
  step 6): variables, secrets, scheduled tasks, debounces, incoming webhook
  secrets, custom metrics and execution history are kept per environment, so
  a test application never reads or writes production's data. Existing rows
  stay with production, whose environment shares the bot's id: its webhook
  URLs and sealed secrets keep working. Each environment receives its
  webhooks at `{WEBHOOK_URL}/webhooks/{environment}/{name}`. Plans and the
  monthly execution quota stay per bot, shared by its environments. Activity
  and the Secrets and Webhooks settings switch between environments with
  `?environment=test`.

- The largest modules are split by family: `run.rs` (values, text, dates,
  rendering), `compile.rs` (compiled program, triggers, expressions,
  messages, command options, value parsers), the runtime's `dispatch.rs`
  (interactions, gateway events, secrets, Discord reads, HTTP requests,
  actions, payloads, replies) and the editor's `blocks.ts` (block definitions
  per family and the toolbox). Tests live in their own files.
- Modal text inputs use Discord's `Label` component instead of the deprecated
  label of a text input in an action row.
- Source maps are only built when they are uploaded to Sentry, and a deploy
  fails if any is left in the web assets.
- Pricing on the landing page, the terms of sale (§1 and §5), the FAQ and the
  "Plans, limits and billing" help article describe the four plans and
  credits, in English and French.
- The Stripe configuration uses `STRIPE_PRICE_*` variables for the six
  subscription prices and the three top-ups, replacing `STRIPE_PRO_PRICE_ID`
  and `STRIPE_PRO_YEARLY_PRICE_ID`.
- Enabled bots keep their Discord client and compiled program in the
  runtime: webhook requests no longer decrypt the token and compile the
  program, and a gateway session opens only for gateway triggers and
  scheduled tasks.
- App, landing and legal pages redesigned with the Disblock design system:
  icon-rail sidebar, preview and debug pane in the block editor, Night theme
  (PR #18, PR #22).
- ROADMAP brought up to date with the pricing and hosting strategy and the V1
  order.
- Prerendered public pages hydrate their HTML instead of rendering it again,
  and load the app only after their first paint (at once for a signed-in
  visitor or an app URL). Lighthouse mobile performance is 99–100 on every
  public page, up from 86–92; the build renders them with the app's own
  route tree so hydration matches.
- Public pages load less and earlier: each page and each language of the
  documentation is a chunk of its own (160 KB of JavaScript on the landing,
  down from 211 KB), its chunks and fonts are preloaded, links prefetch the
  page they lead to, Session Replay loads once the browser is idle, and
  `/assets/*` is cached as immutable. Lighthouse mobile is 100 in every
  category on the landing, pricing, a template, an article and the
  comparison, in English and French, with first contentful paint at 0.9 s,
  down from 1.5–1.7 s. `docs/operations.md` lists the Cloudflare zone
  settings to check.
- Signing in now returns to `/?signed_in=1`, which sets the session hint: the
  landing asks `/api/me` only when the visitor has signed in, so signed-out
  visitors no longer get a 401 in the console (Lighthouse best practices 100).

### Fixed

- The "Made by Disblock" line in the bio of Free bots shows a clickable address.
  It was a Markdown link, which Discord shows as typed in a bio. The hourly check
  replaces the line in the bios that already have it.
- Six triggers never ran, because the bot dropped the Discord events they wait
  for: when a channel is updated, when a role is updated, when an audit log entry
  is created, on a stage event, when webhooks are updated, and when the server's
  emojis or stickers are updated. Bots that already use them start running them.
- A bot whose only triggers are about threads, channels, roles or stages now
  connects to Discord. It showed as online, but never received anything.
- The legal notice no longer shows a note meant for whoever deploys the site.
- The documentation and the home page list every scope of a variable: member,
  user, channel, message, server and whole bot. They only named two, with
  `{server:NAME}`, the former name of `{guild:NAME}`. The comparison page also
  says that a Free bot shows "Made by Disblock" in its bio.
- The staff commands of the ready-made templates are no longer open to every
  member: `/setup-automod`, `/announce-event`, `/setup-audit-webhook` and `/drop`
  ask for Manage Server, `/vckick` for Moderate Members, `/stage-start` and
  `/stage-end` for Manage Channels, and the reaction roles' `/roles-panel` for
  Manage Roles. Bots already made from these templates keep their blocks: choose
  who can run these commands in their trigger blocks.
- The Dynamic Tickets template hides each ticket channel from `@everyone` itself;
  it used to be as visible as its category. Its setup asks for a role of the bot,
  which keeps the bot in the channels it hides. The "Private ticket channel"
  snippet does the same, and the editor asks for the bot's and the staff's roles.
- The Welcome template's embed no longer says "You are join #1", and the `/drop`
  embed names the channel chosen at setup instead of a made-up one.
- An address that names nothing answers 404 with a page that says so, in English
  or French. It used to answer 200 with the home page, which search engines
  could index under any mistyped address.
- HTTP redirects to HTTPS, and a page's address without its final slash
  redirects for good (301) instead of temporarily.
- The questions of the free tools no longer show `**` and backticks.
- An unknown address under `/.well-known/` answers 404 instead of the app's
  page, which assistants took for the document they were looking for.
- Links between public pages end with a slash, like their canonical URLs. Without
  it Cloudflare answered each one with a redirect: a fifth of Applebot's requests
  and nearly half of Epochal's were spent on them.
- A bot's invite link asks for the permissions of every block. Those of blocks
  inside a switch, a try/catch, a cooldown, a transaction, a sample, a parallel
  or any other block that holds blocks were left out, unless it was an "if" or
  a loop.
- The preview shows the messages of blocks inside a switch, a try/catch, a
  transaction, a parallel or any other block that holds blocks, and the
  simulator offers a mock HTTP response for the requests made there.
- The editor finds the problems of blocks inside a switch, a try/catch, a sample
  or a measured duration, which only showed up when saving. The simulator links
  the steps of a switch's second and third cases to the right blocks, and an
  error the server finds in a case names it and highlights its block.
- Two sections of the same colour on the public pages are separated by a seam
  that follows the tab, instead of a grey shape floating on white. The example
  blocks lock together: a C-shaped block's foot takes the tab of its last child.
- The sidebar's "Workspace" title stands clear of the links above it.
- "Every 7 days" and the other intervals no longer start over when the bot or the
  runtime restarts: a long interval could never come to its end. The time of the
  last run is stored, and two runtimes that overlap during a deployment run it
  once.
- Date blocks accept `UTC` as a time zone; they only knew `Etc/UTC`.
- The public site reads in the visitor's language again: its pages, the plan
  comparison and the legal texts are translated anew in 29 languages, some of
  which showed English or another language. The plan cards' prices and billing
  periods, left in English, are translated too.
- The footer of the docs and the help center wraps its 31 languages instead of
  running off the page, and their header no longer overflows on a tablet.
- A tab left open during a deploy no longer ends on "Unexpected Application
  Error!" when it opens a page whose file the deploy replaced: it reloads once
  with the new version, at the address asked for. A page that still cannot load
  says so in the visitor's language, with a button to refresh it. A missing
  file of the build now answers 404; it used to answer the landing's HTML, kept
  by browsers for a year.
- The landing page fits every screen in every language: it no longer scrolls
  sideways on small phones, its header no longer runs over at tablet width, and
  its comparison shows both products on a phone. Prices, lists and buttons of
  the plan cards line up.
- Many deployments at once no longer freeze the server: they queue before they
  take a database connection (`crates/server/src/environment_locks.rs`).
- A misspelt field in a "switch" case or in an HTTP request's authentication is
  refused instead of being dropped with what it holds.
- The "AutoMod acts" trigger can be saved: the server expected another name and
  refused every program that used it.
- An idle server lets the database go to sleep. The waiting list was checked
  every minute, and the delayed tasks of each bot that uses them every second,
  which kept Neon running day and night until its quota ran out. The waiting
  list is now checked every hour and whenever an admin changes the cost guards;
  delayed tasks are read when the next one is due. A dashboard left open stops
  refreshing after ten minutes without input, and refreshes on the next one.
- The editor and the image editor no longer fail when the browser or a password
  manager fills a field in: the key events they send name no key.
- Sentry lists different server errors as different issues. They all carried the
  same stack, the SDK's own, and ended up in one. Page code that could not be
  fetched ahead of time, Session Replay included, is no longer an error, and
  the end-to-end tests report nothing.
- `pnpm production-readiness` requires `SENTRY_AUTH_TOKEN`, and a deploy without
  it warns: production had none, so its errors only showed minified code.
- In development, changing a block's code reloads the editor instead of
  breaking it.
- The admin's audit log filters by the actions the server records. Most of the
  filter's choices matched nothing.
- The first reply to an interaction sends its files. They were left out when
  the bot answered within three seconds.
- A block pressed while one of its fields was open, or after opening an embed's
  colour, no longer stays stuck to the mouse.
- Typing in a long field no longer shows its text twice.
- The Interactions Endpoint URL no longer overflows its card, selects keep
  their chevron away from the edge, and one-line notices are centred.
- `1️⃣` and the other keycap emojis are accepted.
- Decimals are exact at runtime: 1.2 no longer equals 1.7 once truncated.
- Escape in a field typed on a block also restores the draft, the preview and
  the warnings.
- The checklist snippet reads its `items` option, and the "remove reaction"
  block lists members.
- The account export is written to the response as it is read, a thousand
  rows per query, instead of being built whole in one Postgres statement and
  held in memory: a long execution history no longer risks the statement
  timeout or the server's memory. The document's format is unchanged.
- The deploy workflow builds the site with its legal identity, canonical URL
  and help links, read from the environment's GitHub variables; a production
  deploy fails before shipping while one of them is missing.
  `scripts/configure-secrets.sh` asks for them, and reads secret lists whole
  so a failed listing can no longer replace `ENCRYPTION_KEY`.
- API responses carry `nosniff`, `X-Frame-Options: DENY`, `no-referrer` and a
  policy that loads nothing, unless a route sets its own; the text files the
  Worker serves are marked `nosniff`.
- A bot with no gateway trigger and no scheduled task, the case of every Free
  bot once its grace period ends, is now kept by the runtime between
  interactions. Each command or webhook used to load, decrypt and compile it
  again with a fresh rate window, so the per-minute limit and the automatic
  suspension never applied to it, and its server count was never refreshed.
- Interaction follow-ups, temporary messages and edits of the original
  response carry the Free plan's watermark, like every other message.
- Command translations are checked before Discord sees them: a known locale,
  a name Discord accepts and a 1-100 character description.
- Subcommands can be made available in DMs or to user installs: every
  subcommand of a command must state the same availability. Commands
  available outside servers can read their options.
- Incoming webhooks moved from `/api/webhooks/…` on the app's origin to
  `/webhooks/…` on their own origin, `WEBHOOK_URL` (`hooks.disblock.org`): a
  bot could answer with HTML and a script that ran with a visitor's session,
  or set the session cookie. Responses are now sandboxed, and programs cannot
  set `Set-Cookie`, `Content-Security-Policy` or `X-Content-Type-Options`.
  Bot Settings shows the new URL, which senders must be given again.
- Creating a bot stores the bot, its initial snapshot and its production
  environment in one transaction: a failure can no longer leave a bot that
  no environment runs.
- Deleting a bot or an account no longer fails once a version has been
  deployed, and saving no longer fails when history retention prunes a
  version an earlier deployment shipped: that deployment record keeps its
  outcome without the version.
- A bot's environments are the only record of its token, interaction key,
  status and running program; `bots` no longer keeps copies. Replacing a
  token updated only the copy, so production kept the old one after a
  restart, and the dashboard showed a status the runtime no longer wrote.
  The migration moves the latest token and key to production first.
- Deployments queue per environment instead of interleaving, and the
  environment records a version, with its deployment, only once the runtime
  runs it: a version Discord refuses leaves production as it was and is
  logged as a failed deployment.
- Turning a bot off, deleting it or its account, and an admin or rate-limit
  suspension stop its test environment too; it kept its gateway session and
  token in memory until the next restart. Deleting a bot removes the test
  application's commands from Discord, and turning it on, a resume, a plan
  change, the end of the gateway grace period and presence changes reach
  test as well as production.
- An environment's Registered commands list what Discord returned at the
  last synchronization; it was always empty.
- Restoring a version from the history goes live like a save: it used to
  create the version without deploying it while the editor said "Saved and
  live". A save or restore in a bot with a test environment now reads "Saved
  and live in test", with a link to promote it, and no longer shows test's
  program as production's on the overview and settings pages.
- CI refuses a pull request that edits or renumbers a migration already on
  `main`, or adds one that does not sort after `main`'s latest
  (`scripts/check-migrations.sh`).
- serde_json 1.0.157 (RUSTSEC-2026-0649, 0650 and 0659): a deeply nested
  webhook body could overflow the stack of the process hosting every bot.
- A gateway shard saves its resume session every 10 seconds, and only when
  it changed, instead of writing it on every Discord event. Sessions are kept
  per environment: production and test overwrote each other's, so a restart
  resumed one with the other's session.
- Gateway events are handled with at most 16 at a time per bot and 128 in
  all, so one busy bot can no longer use every database connection. The pool
  size is set with `DATABASE_MAX_CONNECTIONS` (10 by default).
- `/interactions` checks the request's headers and age, then reads the
  interaction key from memory (reloaded every 30 seconds, and when a bot
  starts, stops or is deleted) before it touches the database: unsigned
  requests no longer cost a query each.
- Reconfiguring the test application restarts test with the new token, or
  stops it; the previous application's gateway kept running.
- The Environments page is in English and French, shows version numbers
  instead of database ids, and names the version a deploy would send. Its
  deploy button is off when the latest version is already live.
- The Increment Metric block failed on every run: its SQL was missing a space
  (`DO UPDATESET`). Every server query is now checked against the schema at
  compile time (`query!`), except the admin user search, whose filters vary.
- The web app sends a Content Security Policy, HSTS, `nosniff`, a frame
  ban, a referrer policy and a permissions policy on every page. The page
  loader is one inline script, allowed by its hash.
- CI checks the SQLx query cache, runs `cargo audit` and `pnpm audit`, and
  pins every GitHub Action to a commit, which Dependabot updates. Deploy
  secrets reach only the step that uses them. pnpm 11.29.0, with patched
  `ws` and `minimatch`; `sha2` and `pin-project-lite` leave yanked versions.
- Checkout (PR #42): a Stripe customer that Stripe no longer knows is
  replaced instead of failing every checkout; Stripe's error is logged and
  malformed Stripe IDs are refused at startup; a checkout Stripe refused is
  no longer replayed for 24 hours.
- `llms.txt` and `llms-full.txt` are served as UTF-8, and block labels no
  longer show a literal `%%` in the block reference and search.
- Secrets inside HTTP requests wrapped in retry, timeout, parallel or
  duration blocks are resolved before sending.
- Discord could not verify the Interactions Endpoint URL: the web origin now
  forwards `/interactions/*` to the API like `/api/*` (it answered 405), and
  these signed webhooks no longer count against a per-client rate limit
  shared by every bot.
- Every enabled bot holds a gateway session again, so Discord shows it online
  with its presence; a program without gateway triggers connects with the
  base intents only.
- A refused execution quota or a failed program now answers the interaction
  with an ephemeral error instead of leaving "thinking…" unresolved.
- The Docker build copies the Discord capability registry (PR #20).
- The Blockly flyout keeps a fixed size and the canvas outlines are clean.
- The editor page heading is restored.
- The HTTP request block checks the IPv4 address inside NAT64 (`64:ff9b::/96`)
  and 6to4 (`2002::/16`) addresses, and refuses local-use NAT64 and Teredo.
  One client with a resolver that only returns public addresses now serves
  every bot, so connections and TLS sessions are reused.
- Sign-in decides a new account's admission in one transaction, under the
  lock the waiting-list pass takes: a newcomer can no longer be let in past an
  account a concurrent sign-in just put on the waiting list, and two
  simultaneous first sign-ins of one account count one sign-up.
- Foreign keys that are set to null on delete are indexed, so deleting a
  user, bot or campaign no longer scans the referencing tables; the duplicate
  `bot_environments_bot_id_idx` is dropped.
- `sha2` has a single version across the workspace.

### Known issues

- Plans and credits are not yet validated against Stripe test mode on staging
  (workstream B).
- HTTP interactions are not yet validated against a real Discord application
  on staging (workstream A, task 5).
