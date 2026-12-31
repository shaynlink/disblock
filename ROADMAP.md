# Disblock roadmap

Today: Discord login, bot hosting over HTTP interactions with a gateway
session sized to each program's intents, a block editor covering the Discord
platform (program v2: 348 blocks with logic, scoped variables, scores, member
warnings, storage transactions, custom events, durable tasks, loops, retries,
external HTTPS calls, incoming webhooks and encrypted secrets), an in-editor
simulator with saved test scenarios, version history, usage stats, Free,
Nano, Starter, Pro, Ultra and Max plans with prepaid credits on Stripe, a public site with free
Discord tools, and an English and French interface. P0 is done and P1 is done except the
support channels (18).

## Defaults until decided otherwise

- **Market**: international, English first; the interface is also in French.
- **Pricing** (decided by the owner on 3 December 2026, single source in
  [docs/v1-blueprint.md](docs/v1-blueprint.md) section 3): Free on HTTP
  interactions, then Nano (€1.99/month), Starter (€3.99/month),
  Pro (€7.99/month), Ultra (€15.99/month) and Max (€31.99/month)
  per bot, and prepaid credits. During the beta, hosting is free.
- **Hosting region**: US East (Fly `iad`, Neon `us-east-2`), next to Discord,
  for a worldwide audience; EU users' data is transferred under the Data
  Privacy Framework or Standard Contractual Clauses (see the privacy policy).
- **First use case**: community bots (welcome, roles, levels), then
  moderation, then tickets.

## Pricing and hosting strategy (planned)

Disblock has no cash reserve, so the Free plan may never cost more than the
providers' own free tiers until paid subscriptions cover the fixed costs. The
plan below replaces the pricing default above once it ships; the amounts are
to be checked against the real cost per connected bot (RAM on the runtime
machine) and per execution before launch.

Competitors (December 2026): BotGhost Free is 3 commands, 3 events and 5
servers, and its bots sleep after 2 days without activity; Premium is $12.50 a
month per bot ($75 a year) or $25 a month for every bot ($150 a year), and
priority hosting is a separate $15 a month. Bot Designer for Discord sells
premium hosting by the week. Disblock stays at about 55–60% of BotGhost.

| Plan | Price | Contents |
| --- | --- | --- |
| Free (interactions) | €0 | HTTP interactions only: slash commands, buttons, select menus, modals, context menus, every REST action, logic; 3 Free bots per account, 1,000 executions a month, 50 servers, 5 saved variables. No gateway, so no connection to keep open and no sleep. |
| Nano | €1.99/month, €20/year per bot | Interactions only, without the “Made with Disblock” mentions: 25 saved variables, 5,000 executions, 100 servers. |
| Starter | €3.99/month, €40/year per bot | Gateway events (member joins and leaves, message triggers, reactions, edits, bans), scheduled tasks, bot presence, 100 saved variables, 10,000 executions, 250 servers. |
| Pro | €7.99/month, €80/year per bot | Starter with unlimited saved variables, 25,000 executions, 1,000 servers, 30 days of history. |
| Ultra | €15.99/month, €160/year per bot | Pro with 60,000 executions, 5,000 servers, longer history, priority support. |
| Max | €31.99/month, €320/year per bot | Pro with 150,000 executions, 25,000 servers, the longest history, priority support. |
| Credits | prepaid top-ups of €5, €10, €20 | Usage beyond the quotas: extra executions in V1 (1,000 for €0.50); Cloud storage beyond the plans' quotas, SQL storage, media rendering and other platforms later. Never billed after the fact. |

Free on HTTP interactions: Discord can deliver interactions to an
Interactions Endpoint URL instead of the gateway. A bot whose program uses no
gateway trigger costs nothing while idle, and can run on Cloudflare Workers
(`crates/program` has no I/O and can compile to WebAssembly). The editor
already derives each program's gateway intents from its blocks, so it knows
which bots need the gateway.

| # | Feature | Status |
| --- | --- | --- |
| 28 | HTTP interactions runtime: Ed25519 signature check per bot, dispatch, replies within 3 seconds or deferred, endpoint URL set through the guided Developer Portal flow | done: parts 1 (PR #21), 2 (PR #25: answers inside the HTTP response, public-key backfill, route tests, program cache, Discord verification status) and the endpoint verification fix (PR #39) are merged. Staging now covers signed PING, signature rejection, ephemeral command/button/modal replies and a deferred reply; a freshly created Free bot (no migration grace) verified its endpoint and published an HTTP-only command without starting a gateway shard, then its Stripe-sandbox Pro upgrade and a saved gateway-trigger program produced a real ready shard. |
| 29 | Plan check on save: a Free bot cannot use gateway triggers, scheduled tasks or presence; Pro badge on those blocks in the palette | done: every limit of the grid enforced by the server, with the editor hints (PR #26) |
| 30 | Templates marked Free or Pro, with Free variants (roles from a select menu instead of reactions, `/rank` instead of message levels) | done (PR #32): every template tagged and checked against the Free limits; Role Menu, Levels with commands, Verification Gate and Moderation Commands; paid templates locked on Free bots after their grace |
| 31 | Pro, Ultra and Max tiers per bot and prepaid credit wallet in Stripe | done (PR #27): a Stripe-sandbox annual Pro checkout updated the fresh staging bot to Pro and enabled its gateway program; remaining coverage is tier changes and credit top-ups. |
| 32 | Cost guards: global cap on active Free bots, switch to pause Free sign-ups without a deploy, waiting list, per-bot rate limit and emergency stop, Free capacity opened only as subscriptions cover the fixed costs | done: settings and waiting list (PR #29), per-minute limit and emergency stop (PR #30) |
| 33 | Referral: credits for the referrer and a first-month discount for the referred account, granted only once the referred account pays | done (PR #47): referral links and attribution, one €5 credit reward after a first payment, first-month Stripe coupon, annual cap and self/same-customer abuse checks |

Hosting: to decide later. Options noted so far: a cheaper VPS for the gateway
runtime (Hetzner ARM), cloud credits from startup programs (Microsoft for
Startups, AWS Activate), and Cloudflare Workers for the interactions runtime.

Reusable bot secrets are now available per bot: `{secret:NAME}` is encrypted
like a bot token, never returned after it is saved, and can be used only in
outbound HTTP headers, bodies and authentication. Images are drawn in the image
editor, and stored in the Cloud (R2, with a quota per plan). Later platforms and
storage, priced through credits: Cloud space beyond the quotas, files other than
images, per-bot SQL tables driven by blocks, and other platforms (Telegram,
Facebook Messenger, IFTTT-style webhooks), which first need a platform layer
in the program format.

## P0 — required to sell

| # | Feature | Status |
| --- | --- | --- |
| 1 | Stripe subscriptions: plans, checkout, customer portal, webhooks, limits enforced by the server | done |
| 2 | Logic blocks: if/else, comparisons, and/or/not, has role, random, math, wait, stop | done |
| 3 | Persistent data: per-server and per-member variables (counters, points, levels) | done |
| 4 | Rich messages: embeds, buttons and select menus, with "on click" triggers | done |
| 5 | Moderation actions: timeout, kick, ban, delete message, DM a member | done |
| 6 | More events: member leaves, reaction added/removed, scheduled tasks | done |
| 7 | Ready-made templates: welcome, moderation, reaction roles, tickets, levels | done |
| 8 | Validation in the editor: errors on the faulty block, missing intents detected before saving | done |
| 9 | Legal and account: legal notice, terms, privacy policy, GDPR export and deletion | done |
| 10 | Hosting reliability: resume Discord sessions across deploys, execution limits per plan | done |
| 11 | Operations: CI/CD, staging, error tracking, alerts, database backups | done |

## P1 — competitive at launch

| # | Feature | Status |
| --- | --- | --- |
| 12 | Program version history with one-click restore | done |
| 13 | Bot presence: custom status and activity | done |
| 14 | Command permissions and cooldowns | done |
| 15 | Replace the token of an existing bot | done |
| 16 | Usage stats: runs per command and per day, error rate | done |
| 17 | Marketing landing page with pricing and FAQ | done |
| 18 | Support: community Discord server, status page, block documentation | block documentation done: a public page per block category, generated from the catalog so it covers every block (workstream F); the community invite and Better Stack status URL are configured; the HTTP-only Disblock FAQ template provides `/help`, `/docs`, `/status` and `/report`; `pnpm production-readiness` identifies the missing production prerequisites without reading secret values; its Discord application and production deployment remain pending while public DNS and the runtime are down |
| 19 | French and English interface | done |

## P2 — after launch

| Feature | Status |
| --- | --- |
| API access: OAuth 2.1 server, personal tokens, permissions limited to chosen bots | done ([docs/api-access.md](docs/api-access.md)) |
| Public API to read and validate programs, and a CLI | done ([docs/api-access.md](docs/api-access.md)) |
| MCP server and skills for Claude Code and Codex | done ([docs/api-access.md](docs/api-access.md#mcp-server)) |
| Program changes and deployments through the API, the CLI and assistants, opened as blocks in the editor | done ([docs/api-access.md](docs/api-access.md)) |
| Outgoing webhooks | done ([docs/api-access.md](docs/api-access.md#outgoing-webhooks)) |
| WebMCP in the editor | done ([docs/api-access.md](docs/api-access.md#in-the-browser-webmcp)); visitors on Chrome get it once the site has an origin trial token |
| Teams: workspaces and members (a "Team" plan) | to do |
| Community template marketplace | to do |
| Webhooks and external API calls from blocks | done |
| Several runtime workers sharing the bots (dishard), for high availability | to do |
| Command simulator, to test without Discord | done in the editor, with saved test scenarios; persistent state in 23 |

## Editor features on LiliaDB

The editor keeps its browser data in LiliaDB (WebAssembly, persisted in OPFS):
canvas preferences (key/value), drafts (JSON, pruned with SQL), the block
palette search (full-text and vector, fused) and the outline's dependency graph
already use it. These features build on it. Its data stays on one device and
in one tab, so nothing a running bot needs goes there: that stays in Postgres.
Drafts are the exception: they are also saved in Postgres (`bot_drafts`), to
follow their owner from one device to another.

| # | Feature | LiliaDB models | Effort |
| --- | --- | --- | --- |
| 20 | Graph checks in validation: a subflow that ends up calling itself, a variable written but never read or read but never written, a subflow no trigger reaches | graph | done (V1 F2) |
| 21 | One Cmd+K search over blocks, snippets, templates, placeholders and troubleshooting tips, typo-tolerant | full-text, vector, hybrid | done (V1 F2), with search by meaning in French and English from static word vectors |
| 22 | Rename a variable everywhere it is used | graph | done (V1 F2) |
| 23 | Simulator that keeps its member and server variables between runs; the saved test scenarios move from localStorage to LiliaDB and replay after each change (today they run on demand) | key/value, JSON | medium |
| 24 | Automatic local snapshots of the workspace every few minutes, with a diff, alongside the saved versions of 12 | JSON | medium |
| 25 | Richer usage stats (16): executions cached and aggregated in the browser per command and per day | JSON, SQL | medium |
| 26 | Recommendations: templates similar to the bot, and the next block, learned from how templates chain blocks | vector, graph | large |
| 27 | Offline mode: saves queued while the network is down, sent when it returns | JSON | large |

Before shipping them:

- Upstream the LiliaDB WebAssembly fixes and publish `@liliadb/wasm` on npm, to
  replace `web/vendor/`.
- Run `wasm-opt` in LiliaDB's WebAssembly build: the module is about 4.3 MB
  gzipped.
- Share the database between editor tabs (a SharedWorker, or a LiliaDB VFS that
  is not exclusive): today a second tab falls back to memory.

## Order

Merged for V1: the HTTP interactions runtime (28), the limits (29), the Free
and Pro templates (30), the Stripe tiers and credits wallet (31), the cost
guards (32) and the embed footer watermark (workstreams A to D); the public
site (workstream E: pricing, template and comparison pages, `llms.txt`); the
docs and help center (workstream F: a block reference generated from the
catalog); the editor's LiliaDB features 20 to 22 (workstream F2, brought
forward by the owner on 4 December 2026); G1 and G2, the eight `/tools` pages;
and the blog (workstream H: typed EN/FR posts, RSS and SEO). Their staging
validation is left (see docs/v1-blueprint.md). Workstream I is now in progress
with support #18: the existing Disblock community and a hosted status page;
the FAQ bot still needs its production bot configuration. The LiliaDB prerequisites,
23 (the simulator) and the other LiliaDB features remain parallel P2 work after
the V1 foundation.
