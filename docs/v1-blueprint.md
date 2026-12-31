# Disblock V1 blueprint

The plan that takes Disblock from the current beta to a production V1. It is
written for the agents that will build it: each workstream lists its tasks,
the files it touches, what it depends on, and when it is done. Read
[ROADMAP.md](../ROADMAP.md) first; numbers like #28 refer to its tables.

## V1 execution status — 12 December 2026

| Workstream | Status | Next milestone |
| --- | --- | --- |
| A. HTTP interactions runtime (#28) | in validation: parts 1 and 2 are merged (PR #21, #25); staging confirms the signed endpoint, ephemeral command/button/modal responses and a deferred reply | Validate the exact Free-plan/no-gateway case and the gateway transition on save. |
| B. Plans, limits and billing (#29, #31) | merged: limits (PR #26), Stripe tiers and credits (PR #27), public copy (PR #28); in review: Free and Pro templates (#30) | Stripe test-mode validation on staging: Free → Pro → Ultra → cancel, and a top-up spent past the quota with a balanced ledger. |
| C. Cost guards (#32) | merged: settings, admins and waiting list (PR #29), per-minute limit and emergency stop (PR #30); updated: private 6PN admin & CLI tokens | Provision `disblock_token_admin`, issue the first token in CLI, check defaults via `node scripts/admin.mjs staging`. |
| D. Embed footer watermark | merged: runtime, editor preview, pricing and terms (PR #31) | Check a Free bot's reply in Discord on staging, then upgrade it and check the footer is gone. |
| E. Public site, SEO and GEO | merged (PR #33, #34, #35): pricing, templates and BotGhost comparison pages, `llms.txt`, per-page Open Graph images, sitemap `lastmod`; prerendered pages hydrate and load the app after first paint, each page split into its own chunks with its fonts preloaded, for Lighthouse mobile 100 in every category; the landing asks `/api/me` only after a sign-in | Rich Results test on staging. |
| F. Docs & Help | merged (PR #36, #40): a block reference generated from the editor's catalog (one page per palette category, an anchor per block, plan, intents and permissions; French descriptions for every block), block search in the help center, the sidebar's Docs & Help opens `/help`, a "Block docs" link in the block inspector, `HowTo` and `FAQPage` on articles, support and status links when configured | Rich Results test on staging; set the support and status URLs with workstream I. |
| F2. Editor intelligence on LiliaDB (#20–22) | merged (PR #37): one Cmd+K search over blocks, snippets, templates, placeholders and help articles, by words, by close names (typos) and by meaning in French and English (static word vectors); graph checks for subflows no trigger runs and variables never read or never written; renaming a variable everywhere | Try the search by meaning on staging in both languages and widen the quality fixtures from what people type. |
| G. Developer tools | merged: G1 (PR #43) and G2 (PR #49), all eight browser-only Discord tools, EN + FR, metadata and editor-free public bundles | Exercise every tool on staging and run the Rich Results checks. |
| H. Blog | merged (PR #50): typed EN/FR blog engine, eight launch posts, tags, RSS and SEO/GEO | Validate both RSS feeds and a post in Rich Results on staging. |
| I. Support, referral and launch | in progress: referral #33, community/status configuration and the HTTP-only FAQ template are merged; production infrastructure is not configured | Run `pnpm production-readiness --preflight`, configure the reported production prerequisites, deploy once, then complete launch validation. |

Decision recorded: V1 configures each Discord Interactions Endpoint URL through
a guided manual flow in the Developer Portal. Disblock does not call an
unconfirmed application-mutation API. The plans, prices and the 30-day grace
period for gateway triggers on existing Free bots were decided by the owner on
3 December 2026 (section 3).

## 1. V1 definition

V1 is the version that can be sold and promoted publicly:

1. The pricing in [Pricing and hosting strategy](../ROADMAP.md) is live: Free
   on HTTP interactions, Nano, Starter, Pro, Ultra and Max per bot, prepaid credits, with the
   server enforcing every limit and the cost guards in place.
2. Public pages rank and get cited: landing, pricing, docs, blog, developer
   tools, each prerendered with complete SEO and GEO metadata.
3. Users can find help without contacting us: Docs & Help pages, a support
   Discord server, a status page.
4. Free bots advertise Disblock through an embed footer watermark that a paid plan
   removes.
5. Operations are ready: backups, alerts, error tracking, a runbook
   ([docs/operations.md](operations.md)).

Out of V1: other platforms (Telegram, Facebook, IFTTT), SQL storage, files
other than images, teams, the template marketplace, the hosting move. They
stay in ROADMAP.md. The image editor and the Cloud (images imported once and
shown by any bot of the account) joined V1 on 17 December 2026.

## 2. Rules for every agent

- Follow the repository conventions: Rust with `thiserror` in library crates,
  SQLx on `&state.db`, `cargo check` after every significant change, no
  warnings; web with Vite+ (`vp check`, `vp test`), oxlint and oxfmt, no
  ESLint, Prettier or Webpack.
- No TODO, temporary or commented-out code. Finish what you start.
- Every user-facing string is written in English and French. Next to the code,
  write both in `say("Save", "Enregistrer")` (`useSay()` in a component,
  `sayIn(locale)` elsewhere, `say` of `blocks/wording.ts` in block logic);
  longer copy lives in `web/src/lib/i18nCopy.ts` and `web/src/data/`.
  `web/src/bilingual.test.ts` fails on a text in one language only. On the
  server, an error the owner reads is a `Bilingual` or implements `French`
  (`crates/program/src/french.rs`).
- Public pages use the Disblock design system (tokens in `web/src/index.css`,
  Night theme, `appButtonClass`, `Logo`), and are prerendered by the
  `disblock-seo-prerender` plugin in `web/vite.config.ts`.
- Every limit is enforced by the server. The web app only displays it.
- One workstream per branch and pull request. Run the unit tests, the e2e
  tests (`playwright test`) and the build before opening it.
- Never put a real price, limit or claim in copy without checking it against
  the code or this file. Section 3 is the single source for amounts.

## 3. Decisions (single source of truth)

Change an amount here first, then in code and copy.

Every paid plan is sold per bot. `crates/core/src/plans.rs` holds these
amounts; the web app reads them from `GET /billing/plans`.

| Item | Free | Nano | Starter | Pro | Ultra | Max |
| --- | --- | --- | --- | --- | --- | --- |
| Price per month | €0 | €1.99 | €3.99 | €7.99 | €15.99 | €31.99 |
| Price per year | €0 | €20 | €40 | €80 | €160 | €320 |
| Bots | 3 Free bots per account | per bot | per bot | per bot | per bot | per bot |
| Triggers | interactions only: slash and context-menu commands, buttons, select menus, modals | same as Free | + gateway events, scheduled tasks | same as Starter | same as Starter | same as Starter |
| DCU per month | 1,000 | 5,000 | 10,000 | 25,000 | 60,000 | 150,000 |
| Servers | 50 | 100 | 250 | 1,000 | 5,000 | 25,000 |
| Saved variables | 5 | 25 | 100 | unlimited | unlimited | unlimited |
| Execution history kept | 7 days | 7 days | 14 days | 30 days | 90 days | 180 days |
| Version history | last 10 | last 20 | last 30 | last 50 | unlimited | unlimited |
| Public API, requests per minute for the account's best plan | 60 | 60 | 90 | 120 | 300 | 600 |
| Outgoing webhooks | 1 | 1 | 2 | 3 | 10 | 25 |
| Cloud images, per account | 20 MB, 50 images | + 100 MB, 200 images per bot | + 500 MB, 1,000 images per bot | + 5 GB, 10,000 images per bot | + 20 GB, 40,000 images per bot | + 50 GB, 100,000 images per bot |
| Bot presence (status) | no | no | yes | yes | yes | yes |
| Embed footer watermark | yes | removed | removed | removed | removed | removed |
| Support | community | community | community | community | priority | priority |

Nano and Starter, and the amounts of Pro, Ultra and Max, were decided on
30 December 2026.

- DCU (Disblock Compute Unit): what the plans count. A run costs 1, plus 1 for
  each canvas it draws above 500,000 pixels and 2 above 2,000,000
  (`Execution::units`). A feed runs once per new item. The per-minute limits
  below count runs, not DCU.
- Credits: prepaid top-ups of €5, €10 and €20, never billed after the fact.
  In V1 they buy extra DCU only (1,000 DCU = €0.50), spent when
  a bot passes its monthly DCU; storage beyond the quotas and media use
  them after V1.
- Credit cap: an owner can cap the credits each bot spends in a month, from €0
  to €1,000 in steps of €0.50 (decided on 27 December 2026). No cap by default:
  only the account's balance limits the bot.
- Cloud: the space belongs to the account, not to a bot. Every account has the
  Free space, and each bot on a paid plan adds its own. Sizes are decimal
  (1 GB = 1,000,000,000 bytes). One image is at most 4 MiB and 2048 pixels a
  side, after the browser reduced it. When a plan ends nothing is deleted:
  images are still shown, and imports wait until there is room.
- Free bots never sleep: a bot that only handles interactions holds no
  connection and costs nothing while idle.
- Servers: Discord cannot stop a bot from being invited, so a bot over its
  plan's server count answers interactions with an upgrade notice instead of
  running its program.
- Existing bots keep their gateway triggers for 30 days on Free after
  workstream B ships, with a dashboard notice (there is no production yet,
  so no grandfathered prices).
- Referral: when a referred account first subscribes to Pro or above, the
  referrer gets €5 of credits; a cheaper plan or a top-up earns less than the
  reward, so neither grants it. The referred account gets 50% off its first
  month on any plan. Cap: 20 rewarded referrals per account per year.
- Positioning: events from Starter, well below BotGhost (Premium $12.50 per bot), a
  Free plan that never sleeps, a simulator and version history BotGhost
  lacks.

Cost guards (workstream C), decided on 3 December 2026. These are defaults:
admins change them from the admin page, without a deploy.

| Setting | Default |
| --- | --- |
| Free sign-ups | open |
| Active Free bots, all accounts | 500 |
| Executions per minute, per Free bot | 60 |
| Executions per minute, per paid bot | 600 |
| Automatic suspension | after 5 minutes in a row over the per-minute limit |

- Admins authenticate against the private 6PN listener (`:8081`, accessed via
  `fly proxy`) with per-user Bearer tokens stored in `admin_tokens` and
  managed strictly via CLI ([docs/operations.md](operations.md)), never from the
  public web app.
- New accounts wait on the waiting list when Free sign-ups are closed, the cap
  is reached, or others are already waiting. They are let in by order of
  arrival as room frees up, or by an admin. A bot with a paid plan always
  runs, and paying admits its owner.

## 4. Workstreams

Dependencies: A blocks B. B blocks C. D, E, F, G and H can run in parallel
with A to C. I runs last.

### A. HTTP interactions runtime (#28)

Goal: a bot without gateway triggers runs entirely from HTTP interactions,
with no gateway connection.

Tasks:
1. Add an interactions endpoint to `crates/server`: `POST /interactions/:bot_id`,
   verify the Ed25519 signature with the bot application's public key
   (stored when the bot is connected), answer `PING`, dispatch commands,
   components and modals to the same interpreter path as the gateway.
2. Answer within 3 seconds; when the program waits, makes HTTP calls or does
   several REST calls, send a deferred response and follow up through the
   interaction webhook.
3. When a bot is connected or its token replaced, store the application's
   public key and set its Interactions Endpoint URL through the Discord API.
   Check that this works with the bot token; if Discord refuses, show the
   URL and step-by-step instructions in the add-bot dialog instead.
4. Choose the transport per bot from the program's derived intents: no
   gateway trigger means HTTP only and no gateway session.
5. Execution quota and activity logging identical to the gateway path.

Progress (PR #21, 2 December 2026):

- Done: task 1 (`crates/server/src/interactions.rs`: Ed25519 and timestamp
  checks, `PING`, autocomplete (fixed or computed), dispatch to the shared
  interpreter); task 3 through the guided manual flow recorded above (the
  public key is stored on connect and token replacement, the endpoint URL and
  steps are shown in bot settings); task 4 (`Runtime::start` opens no gateway
  session when the program has no gateway trigger and no schedule); task 5
  (the HTTP path reuses `run_interaction`, so quota and logging match).
- Partial: task 2. The route always answers with a deferred response, which
  breaks modals (they must be the first response), makes ephemeral replies
  public (the defer carries no flag), shows "thinking…" for instant replies,
  and leaves the defer unresolved when the quota is refused.

Part 2 (branch `feat/v1-http-interactions-sync`, 3 December 2026): tasks 1
to 4 below are done in code and tested; task 5 remains.

1. Done. Answer inside the HTTP response: `InteractionReply` in
   `runtime/dispatch.rs` gets an HTTP mode where the initial response
   (reply, update, modal or the defer chosen by `Reply::prepare`) goes back
   to the route through a `oneshot` channel instead of `create_response`.
   The route waits up to 2.5 seconds, then returns the defer `prepare` would
   send and tells the task to continue with `update_response` and
   follow-ups. A refused quota or a program error before any response
   becomes an ephemeral error reply. Remove `http_deferred_response` and
   `http_reply_state`. Unit tests: ephemeral first reply, modal first, `wait`
   first. Built as `runtime/interaction_ack.rs`: the program claims the
   channel right before its first response, so the route and the program
   never both answer.
2. Done. Backfill `interaction_public_key` for enabled bots with an empty key in
   `Runtime::start_enabled`, with `GET /applications/@me` as in
   `bots.rs::verify_bot_token`; log failures and leave the bot unchanged.
3. Done. Route tests in `interactions.rs` (`sqlx::test` and a generated Ed25519
   key): valid `PING` returns `PONG`; tampered body, stale timestamp,
   disabled bot and empty key return 401. `PING` is recognised from its
   type alone, so Discord's endpoint check never fails on a field the full
   interaction model requires.
4. Done. Keep the compiled program and HTTP client of HTTP-only bots in the
   runtime's bot map, refreshed by `start` and `stop`, so a request no longer
   decrypts the token and reloads the program. Store
   `interactions_verified_at` on the first valid `PING` and show "Verified by
   Discord" or "Waiting for Discord" in bot settings (EN and FR copy, e2e
   assertion).
5. In progress. Staging validation with a real Discord application is recorded
   in PR #65: Discord accepted the signed `PING`; a tampered request returned
   401; a slash command returned an ephemeral HTTP response; its button opened
   a modal and the modal submit returned an ephemeral HTTP response; and a
   program waiting four seconds returned a deferred ephemeral response. These
   checks use the isolated staging application and server. The Fly runtime also
   recorded zero gateway sessions for the HTTP-only program. The test bot is
   Pro, so the exact Free-plan/no-gateway assertion and the gateway-transition
   check still remain.

Done when: a Free bot with a slash command and a button works with its
gateway session closed, the signature check rejects tampered requests (test),
deferred replies work for a program with a `wait` block, and a bot that gains
a gateway trigger switches to the gateway on save.

### B. Plans, limits and billing (#29, #31)

Goal: the plans of section 3, enforced by the server, sold through Stripe.

Tasks:
1. Plan model per bot (Free, Nano, Starter, Pro, Ultra, Max); migrations; limits from one
   Rust module (`crates/core/src/plans.rs`, used by `billing.rs` and
   `runtime/quota.rs`) with the amounts of section 3.
2. Save-time checks: refuse gateway triggers, scheduled tasks, presence and
   extra variables on the plans without them, with an error on the offending block and an
   "Upgrade this bot" action.
3. Editor: Starter+ badge on gateway, schedule and presence blocks in the palette
   and block search; capability row in the block inspector.
4. Stripe: monthly and yearly prices for each paid plan, credit top-ups
   (one-time payments); checkout, customer portal (tier changes), webhooks
   updating plans and credit balances.
5. Credits wallet: balance per account, ledger table, spent when a bot passes
   its monthly executions; when the balance is empty the bot stops at its
   limit as today.
6. Billing page per bot and a new account billing page: plan, usage this
   month, credits, history, upgrade and top-up buttons.
7. Beta migration: existing bots keep gateway triggers on Free for 30 days
   (`bots.gateway_grace_until`), with a dashboard notice; then those triggers
   pause until the bot is upgraded.

Done when: every limit of section 3 has a server test, a Free bot cannot save
a gateway trigger, upgrading and downgrading through Stripe test mode updates
the bot within one webhook, and the credit ledger balances.

Staging evidence, 12 December 2026: a Discord application and bot created
after the plans migration started on Free, with no migration grace. Discord
verified its Interactions Endpoint URL and the bot published an HTTP-only
`/ping` program without a gateway shard. The editor kept the Pro gateway
templates unavailable on that plan. The same isolated bot was installed only
in the HTTP staging guild, upgraded to Pro through Stripe sandbox, and then
saved a program with an invite-deletion gateway trigger; the staging runtime
logged its shard as ready. The test bot intentionally remains Pro on staging
as a reusable gateway fixture.

### C. Cost guards (#32)

Goal: the Free plan can never cost more than the budget allows.

Tasks:
1. Admin settings stored in the database, changeable without a deploy:
   maximum active Free bots, Free sign-ups open or closed, per-bot rate limit
   (executions per minute).
2. Waiting list when Free sign-ups are closed or the cap is reached: the
   account is created, its bots stay inactive, and it is let in by order of
   arrival; paid accounts always pass.
3. Per-bot emergency stop: an admin or an automatic rule (rate limit exceeded
   for N minutes) suspends a bot and tells its owner why.
4. An admin-only page or CLI command to read and change these settings and
   see active bots per plan.

Done when: closing sign-ups puts new Free accounts on the waiting list, the
rate limit suspends a looping bot in a test, and none of it needs a deploy.

### D. Embed footer watermark

Goal: Free bots advertise Disblock in a way that does not annoy members.

Tasks:
1. In the interpreter, when the bot's plan is Free, add a footer to rich
   messages: "Made with Disblock" with the Disblock icon, only when the
   embed has no footer of its own; a footer of its own replaces the mention
   (changed on 24 December 2026, it was appended before).
2. Plain text messages are not changed. Messages made with layout blocks
   (Components V2) refuse embeds: the mention is their last line, in small
   text (added on 28 December 2026).
3. Pro removes it. The simulator and Discord preview in the editor show it
   for Free bots, so what you see is what is sent.
4. Mention it in the pricing table and the terms.

Done when: interpreter tests cover embeds with and without a footer and the
length limit, and the preview matches.

Decided on 3 December 2026: one mention per message, on the **last embed**
only, and paid plans remove it automatically (no per-bot option). The
runtime adds it after the last placeholders are filled in, and leaves the
message unchanged when the embed has a footer text of its own or the mark does
not fit in the message's 6,000 characters.
`crates/program/fixtures/watermark.json` holds the cases both the runtime
(`crates/program/src/watermark.rs`) and the editor
(`web/src/blocks/watermark.ts`) are tested against. The icon is
`web/public/disblock-icon.png`, linked on `PUBLIC_URL` when it is HTTPS.

Added on 24 December 2026: "Made by Disblock" on the profile of Free bots
(`crates/runtime/src/attribution.rs`). A line with the site's address ends the
application's description, which Discord shows as the bio; the address is bare
because Discord does not render Markdown links there. The owner's text is never
cut, so a description without room for the line keeps none. Bots with a gateway
session also have it as their status, without a link, which Discord does not
render there. A paid plan or leaving Disblock removes the line.

### E. Public site, SEO and GEO

Goal: every public page is prerendered, indexable, and easy for search
engines and AI assistants to cite.

Tasks:
1. Routes under `/` and `/fr/`: `/pricing`, `/docs/...`, `/blog/...`,
   `/tools/...`, `/compare/botghost`, `/templates/...`; all added to the
   prerender plugin, the sitemap (with `lastmod` and `hreflang`
   alternates) and `robots.txt`.
2. Metadata per page: title, description, canonical, Open Graph and Twitter
   cards with a generated image per page, `hreflang`, JSON-LD
   (`SoftwareApplication` with `offers` from section 3, `FAQPage`,
   `HowTo` for guides, `Article` for posts, `BreadcrumbList`).
3. GEO: `llms.txt` and `llms-full.txt` at the root summarizing what Disblock
   is, its plans and links to the docs; short factual answers at the top of
   each doc page; comparison and pricing facts as tables in HTML, not images.
4. Pricing page: the plan table of section 3, a feature comparison, the
   credits explained, the FAQ (limits, downgrade, cancellation, refunds).
5. Comparison page against BotGhost: facts with their date and source links.
6. Performance: Lighthouse 95 or more on every public page, no client-side
   only content on public pages.

Done when: the build writes every page with its metadata, the sitemap
validates, structured data passes Google's Rich Results test, and
`landing.test.tsx`-style tests cover each new page type (one `<h1>`, landmarks,
canonical, JSON-LD present).

### F. Docs & Help

Goal: a public documentation site and an in-app Docs & Help page replacing the
current dialog.

Tasks:
1. Content source: Markdown files in `web/src/content/docs/{en,fr}/`,
   rendered at build time (no runtime Markdown parser in the app bundle).
2. Sections: Getting started (create the Discord application, add the bot,
   first command), Concepts (triggers, interactions vs gateway, variables and
   scopes, placeholders, limits), one page per block category generated from
   the block catalog (`web/src/blocks/catalog.ts`) so it never drifts,
   Templates, Billing and plans, Troubleshooting (common Discord errors,
   missing intents, permissions), FAQ.
3. In-app Docs & Help page at `/help`: search over docs and blocks (reuse
   `blockSearchIndex`), links to the support server and status page; the
   block inspector's docs link opens the block's page.
4. Docs pages carry `HowTo`/`FAQPage` structured data where they fit.

Done when: every block in the catalog has a generated docs entry (test), the
help page replaces `BlockDocsDialog` as the sidebar entry, and docs pages are
in the sitemap.

Deviations decided by the owner on 4 December 2026:
- The articles stay typed TypeScript (`web/src/data/docsArticles.{en,fr}.ts`)
  rather than Markdown. They are already prerendered and split per language,
  so the goal of task 1 (no runtime Markdown parser) holds, and the types
  check every step, question and callout.
- The help center searches blocks with a small search over the generated
  `blockReference.json` instead of `blockSearchIndex`: LiliaDB is WebAssembly
  and stays in the editor, so public pages keep their Lighthouse scores.
- `BlockDocsDialog` stays in the editor for one-click insert, with a docs
  link on each block; the sidebar entry opens `/help`.

### F2. Editor intelligence on LiliaDB

Decided by the owner on 4 December 2026: LiliaDB carries the editor's complex
features, together with local embeddings, before G. It takes ROADMAP #20, #21
and #22 out of P2.

1. One search (Cmd+K, `web/src/search/`) over blocks, snippets, templates,
   placeholders and help article sections, in the interface's language. Three
   channels in LiliaDB fused by Reciprocal Rank Fusion: BM25 full-text,
   character trigrams of names (typos), and meaning vectors of the text.
2. Meaning comes from static word vectors: one 128-dimension vector per word,
   distilled once with Model2Vec from `BAAI/bge-m3` over about 41,000 French
   and English words (`scripts/embeddings/distill.py`). A text's vector is the
   mean of its words'. Not a transformer in the browser: no model runtime, a
   file of a few MB fetched once, and a query costs microseconds. Not an LLM.
3. Graph checks: the dependency graph is stored in LiliaDB once the workspace
   settles, and reachability from the enabled triggers finds subflows no
   trigger runs; the outline's counts find variables written and never read,
   or read and never written. Warnings only, never blocking a save.
4. Renaming a variable rewrites its blocks, loops and `{var|member|server:…}`
   placeholders in one undo step, from the outline or a variable block's menu.

Done when: the search's quality fixtures pass in both languages
(`searchIndex.test.ts`), every template passes the graph checks without a
warning, and the rename is undone in one step (tests).

### G. Developer tools (public, for referencing)

Goal: free tools that rank on their own searches and lead to Disblock. Each
is a prerendered page under `/tools/` with an explanation, the tool, an FAQ,
and a call to action ("Build this into a bot with Disblock").

Tools, in order:
1. Embed builder with live Discord preview, JSON export, and "open in
   Disblock" (reuse `web/src/blocks/embedBuilder.ts` and `DiscordPreview`).
2. Permission calculator: permission checkboxes to integer and back, invite
   link generator with scopes.
3. Discord timestamp generator (reuse `discordFormat.ts`).
4. Text formatting preview: Markdown, spoilers, code blocks, mentions.
5. Button and select menu (components) builder with JSON export.
6. Snowflake decoder: ID to creation date.
7. Color picker with Discord embed colors and integer conversion.
8. Slash command JSON builder and validator against Discord's limits (reuse
   the limits in `crates/program` exposed to the web).

Done when: each tool works without signing in, runs entirely in the browser,
has its page metadata, and is linked from the footer and docs.

Decided by the owner on 7 December 2026: G ships in two pull requests. G1
lays the ground the other tools and the blog reuse (the `tools` page family,
`ToolLayout`, the editor-free Discord modules in `web/src/discord/` and the
shared `DiscordMessageView`) and ships tools 1 to 4; G2 ships tools 5 to 8.

What G1 built:
- `DISCORD_LIMITS` lives in `web/src/discord/discordLimits.ts`; the fixture
  `crates/program/fixtures/discord_limits.json` is checked against the
  compiler's constants in Rust and against the table in TypeScript.
- One permission table (`web/src/discord/permissions.ts`, labels in English
  and French) serves the calculator, the bot's invite link and the program
  diff's permission list.
- "Open in Disblock" keeps the message in session storage, asks the visitor
  to sign in if needed, and adds it to the chosen bot's editor as a block
  (`?import=embed`).
- `disblock-seo-prerender` fails the build when a public page preloads
  `blocks/validate.ts`, `blocks/generate.ts`, `lib/i18nCopy.ts`, Blockly or
  LiliaDB.

#### Plan for G2 (tools 5 to 8)

Branch `feat/v1-tools-2`, cut from `main` once G1 is merged. It adds four
pages to the G1 family and changes nothing in how a tool page is built.

Slugs, in index order after the G1 tools: `discord-components-builder`,
`discord-snowflake-decoder`, `discord-color-picker`,
`discord-slash-command-builder`. The same slugs serve `/fr/`, as in G1.

Step 0, the ground the four tools share:
1. Register each tool where G1 registered its own: `TOOL_SLUGS`,
   `TOOL_UPDATED` and `TOOL_RELATED` (`web/src/data/toolsMeta.ts`),
   `ToolUis` (`toolsData.ts`), `toolsCopy.en.ts` and `toolsCopy.fr.ts`,
   `PUBLIC_PAGE_MODULES` and its sources (`pages/publicPageModules.ts`), one
   page under `web/src/pages/tools/`. Routes, sitemap, `llms.txt`, Open
   Graph cards and JSON-LD follow from these lists.
2. Replace `lib/pendingEmbed.ts` with `lib/pendingImport.ts`: one entry in
   session storage, tagged `embed`, `components` or `command`, each checked
   by its own guard. The editor reads `?import=<kind>`, the bots page passes
   the waiting kind; the embed builder moves to it in the same commit.
3. The pure logic of each tool lives in `web/src/discord/`, with no imports
   from the editor, so the build guard of G1 keeps holding.

Tool 5, components builder (`discord/components.ts`):
- Up to `MAX_COMPONENT_ROWS` rows; a row holds up to `MAX_ROW_BUTTONS`
  buttons or a single select menu, as Discord requires. Buttons: the five
  styles, link buttons with a URL (`MAX_BUTTON_URL_LEN`), emoji, disabled.
  Select menus: string (options with label, value, description, emoji,
  default) and user, role, mentionable and channel menus with channel types;
  placeholder, minimum and maximum values.
- It builds the editor's own `ComponentRow` type, which covers all of the
  above, so "Open in Disblock" adds a message block with these rows and no
  conversion is lost. JSON in and out through `componentRowsToJson` and
  `componentRowsFromJson`; live preview in `DiscordMessageView`.
- Checks: every length against `DISCORD_LIMITS`, `custom_id` unique within
  the message, minimum ≤ maximum ≤ number of options, a URL on link buttons
  and on them only.

Tool 6, snowflake decoder (`discord/snowflake.ts`):
- Accepts an ID, a mention (`<@…>`, `<@&…>`, `<#…>`) or a message link,
  and decodes each ID in it with `BigInt`: creation time
  (`(id >> 22) + 1420070400000`), worker, process and increment.
- Shows the date in the visitor's time zone and in UTC, its age, and the
  Discord timestamp code (reuse `discordTimestampToken`). The reverse: a
  date to the smallest ID created at or after it, for `before`/`after`
  searches.
- Test vector from Discord's documentation: `175928847299117063` is
  2016-04-30 11:18:25.796 UTC, worker 1, process 0, increment 7.

Tool 7, colour picker (`discord/colors.ts`):
- Conversions between hex, the decimal integer Discord's API takes, RGB
  and HSL, built on `hexToColorInt` and `colorIntToHex`.
- Swatches: the twenty role colours of Discord's role editor and Discord's
  brand colours, each with its hex and integer.
- Preview of an embed's side bar and of a role name, in Discord's dark and
  light themes, with the contrast ratio of the role name on each. Says that
  `0` means "no colour" for roles.
- "Use in the embed builder" opens the embed builder with the colour set
  (`?color=5865f2`, read once on load).

Tool 8, slash command builder and validator (`discord/slashCommand.ts`):
- Builds a `CHAT_INPUT` command: name, description, options of the nine
  kinds, subcommands and subcommand groups, choices, minimum and maximum
  value or length, channel types, autocomplete, default member permissions
  (reuse `discord/permissions.ts`), contexts and NSFW.
- Validates pasted JSON as well as the built command and lists every error
  with its JSON path: name pattern (1 to 32 lowercase letters, digits, `-`
  or `_`), lengths, at most 25 options, choices and subcommands, required
  options before optional ones, choices and autocomplete exclusive, groups
  nested one level at most, and the 4,000 characters Discord allows across a
  command's names, descriptions and choice values.
- The limits it needs and the fixture lacks (choice name and value length,
  the 4,000-character total) are added to `crates/program/src/compile.rs`,
  enforced there on save, and added to `discord_limits.json` and
  `DISCORD_LIMITS`, so the parity test covers them.
- Exports the JSON for `PUT /applications/{id}/commands` with a `curl`
  example; "Open in Disblock" adds the command as a `slash_command` or
  `slash_subcommand` trigger, whose `CommandOption` fields match the
  builder's; it names any field the editor does not keep.

Tests: a unit test file per `discord/` module (every limit, both edges); the
copy test of `toolsData.test.ts` covers the new tools in both languages;
`seo.test.ts` checks each new page (one `<h1>`, canonical, `WebApplication`
and `FAQPage`); `e2e/tools.spec.ts` runs each tool signed out, with a JSON
round trip for tools 5 and 8 and "Open in Disblock" for both.

Links: `TOOL_RELATED` for each tool; the docs articles "Triggers" (slash
command builder), "Messages and placeholders" (components builder, colour
picker) and "Troubleshooting" (snowflake decoder) link to them; the footer
keeps one link to `/tools`.

### H. Blog and content

Goal: steady organic traffic around the first use cases.

Tasks:
1. Blog engine: Markdown posts in `web/src/content/blog/{en,fr}/` with
   front matter (title, description, date, author, tags), index and tag
   pages, RSS feed, prerendered.
2. Launch posts (English first, French after): how to make a welcome bot
   without code; reaction roles vs select-menu roles; a levels system for a
   Discord server; slash commands explained; Discord bot hosting options
   compared; BotGhost alternatives; moderation bot setup; ticket bot setup.
3. Each post links to the matching template and tool.

Done when: the blog builds from Markdown, has an RSS feed, and the first
eight posts are published in English.

Deviations decided by the owner on 7 December 2026:
- Posts are typed TypeScript (`web/src/data/blogPosts.{en,fr}.ts`, sections
  as `DocArticleSection`), like the docs articles, rather than Markdown with
  front matter: no runtime parser, and the types check every block.
- The author is the Organization "Disblock" ("the Disblock team"); no
  person's name is published.
- Each post ships in English and French together, so every page keeps its
  translation, hreflang and sitemap entry.
- H starts after G1 (it links to the tools) and runs in parallel with G2.

#### Plan for H

Branch `feat/v1-blog`, cut from `main` once G1 is merged, alongside G2.

1. Data, split like the tools so routes never load post text:
   - `web/src/data/blogMeta.ts`: `BLOG_SLUGS`, `BLOG_TAGS`, the publication
     and update date of each post (sitemap `lastmod`, RSS), its tags, and
     `BLOG_RELATED` (templates as `TemplateId`, tools as `ToolSlug`, docs as
     `DocSlug`, so the types reject a dead link).
   - `web/src/data/blogData.ts`: the `BlogPost` type (title, summary,
     `seoTitle`, `seoDescription`, `sections: DocArticleSection[]`), the
     blog's own copy (index, tag names, "related", dates), and one loader per
     language, as `loadToolsCopy` does; `blogPosts.en.ts`, `blogPosts.fr.ts`
     and `blogPostsAll.ts` for the build. If a language's chunk passes
     30 kB gzipped, it is split into one chunk per post.
2. Routes and pages: `blog`, `blog/<slug>` and `blog/tag/<tag>` in
   `PublicPageKind` and `PUBLIC_PAGE_KINDS`; `pages/BlogIndexPage.tsx` (the
   index and the tag pages, newest first) and `pages/BlogPostPage.tsx`
   (date as `<time>`, reading time from `readingMinutes`, tags, sections
   through `DocBlockView`, related templates, tools and docs, previous and
   next post, `PublicCta`). "Blog" joins `PublicSection`, the header and
   the footer.
3. SEO and GEO:
   - Post: `BlogPosting` (headline, description, `datePublished`,
     `dateModified`, `inLanguage`, image from its Open Graph card, author
     and publisher the Organization "Disblock"), `BreadcrumbList` Home ›
     Blog › post, and `HowTo` or `FAQPage` when the post has steps or
     questions (reuse `articleHowTo` and `articleFaq` of
     `seo/pages.ts`). Index: `Blog` listing its posts.
   - Open Graph card, `hreflang` and canonical for each post; the index and
     posts in the sitemap. Tag pages hold one or two posts each at launch:
     prerendered with `noindex, follow` and left out of the sitemap until a
     tag holds three posts, a rule the code computes.
   - `llms.txt` gains a "Blog" section (title, link, summary per post).
4. RSS: `/blog/rss.xml` and `/fr/blog/rss.xml`, RSS 2.0 with `atom:link`
   self, one item per post (canonical URL as `guid`, RFC 822 `pubDate`,
   summary, tags as `category`), written by the build next to the sitemap
   (`rssXml(siteUrl, locale)` in `src/seo/`), announced by a
   `<link rel="alternate" type="application/rss+xml">` on blog pages.
5. The eight posts, each in English and French in the same commit:

   | Slug | Templates | Tools | Docs |
   | --- | --- | --- | --- |
   | `welcome-bot-without-code` | `welcome`, `verification_gate` | embed builder, timestamp generator | triggers, messages and placeholders |
   | `reaction-roles-vs-select-menu-roles` | `reaction_roles`, `role_menu` | components builder | triggers |
   | `discord-levels-system` | `levels`, `command_levels` | embed builder | logic and variables |
   | `discord-slash-commands-explained` | `moderation_commands` | slash command builder, permissions calculator | triggers, Discord setup |
   | `discord-bot-hosting-options` | — | — | plans and billing |
   | `botghost-alternatives` | `role_menu`, `command_levels` | — | plans and billing |
   | `discord-moderation-bot-setup` | `moderation`, `moderation_commands`, `automod_shield` | permissions calculator | Discord setup |
   | `discord-ticket-bot-setup` | `tickets`, `dynamic_tickets` | components builder | triggers |

   The links to G2's tools land with whichever of G2 and H merges second.
   Hosting and BotGhost posts also link `/pricing` and `/compare/botghost`.
6. Writing rules for every post:
   - Two or three sentences at the top answer the title's question.
   - Every price, limit and plan comes from section 3; every competitor
     fact carries its date and a source link, as on the comparison page.
   - Free and Pro are stated honestly, as `templateCatalog.ts` tags them:
     `welcome`, `reaction_roles`, `levels`, `moderation` and
     `automod_shield` need gateway triggers, so Pro; each of those posts
     shows the Free route (`verification_gate`, `role_menu`,
     `command_levels`, `moderation_commands`).
   - Blocks are named with the inline syntax (`[[trigger:member_join]]`),
     so tests catch a renamed block.
   - The French text is written for French readers, with the same section
     ids as the English.
7. Tests: `blogData.test.ts` (same slugs and section ids in both languages,
   every inline block in the catalog, every post links at least one
   template and the tools of the table, dates valid and update ≥
   publication, `seoTitle` ≤ 60 and `seoDescription` ≤ 160 characters);
   `seo.test.ts` (post: one `<h1>`, canonical, `hreflang`, `BlogPosting`;
   RSS parses with eight items and absolute links; sitemap has posts and no
   tag page); `e2e/blog.spec.ts` (index → post → template page, and the
   language switch keeps the post).

Shared files with G2: `publicRoutes.ts`, `publicPageModules.ts`,
`seo/pages.ts`, `seo/build.ts`, `seo/llms.ts`, `seo/ogImage.ts`,
`PublicChrome.tsx` and `seo.test.ts`. Both only add entries to them; the
branch that merges second rebases and keeps both lists.

Done when, with the owner's deviations: the blog builds from the typed
posts, the eight posts are live in English and French, both RSS feeds pass
the W3C feed validator on staging, and a post passes the Rich Results test.

### I. Support, referral and launch

Progress (12 December 2026): referral #33 is delivered. Support #18 uses the
existing Disblock Discord server (never Disblock Ops); its requested support
role and member-facing channel names are configured, and the permanent invite
is in `SUPPORT_DISCORD_URL`. The Better Stack hosted page at
`https://disblock.betteruptime.com/` displays the web application and API /
interactions monitors, with e-mail alerts to the primary responder;
`STATUS_PAGE_URL` is configured too. Both monitors correctly report down:
`disblock.org` has no DNS resolution and `disblock-api` has no Fly machines.
`pnpm production-readiness` now reports the exact missing GitHub and Fly
configuration, without exposing secret values, before a production promotion.
The Disblock-built HTTP-interactions FAQ template is ready: it provides
ephemeral `/help`, `/docs`, `/status` and `/report` commands, bilingual docs
links and no gateway triggers. Creating its Discord application and deploying
it to production remain pending. The public site already reads these variables
at build time; its links stay absent until a production deployment succeeds.

Tasks:
1. Support Discord server: channels (announcements, help, showcase, bugs,
   feature requests), roles, a Disblock bot built with Disblock answering FAQ
   commands; invite link in the footer, docs and help page (ROADMAP #18).
2. Status page (a hosted status service or a page fed by the server's health
   checks), linked from the footer and help page (ROADMAP #18).
3. Referral (#33): referral link per account on the account page, tracking
   at sign-up, rewards from section 3 granted by the Stripe webhook on the
   referred account's first subscription from Pro up, abuse checks (same payment method,
   self-referral).
4. Landing and pricing copy updated to section 3, with the watermark and the
   Free plan described honestly.
5. Legal: terms and privacy updated for credits, referral, watermark and
   waiting list.
6. Launch checklist: Stripe live mode, webhooks, backups tested by a restore,
   alerts, Sentry release, `docs/operations.md` updated, announcement posts.

Done when: the checklist in section 5 passes.

## 5. V1 release checklist

- [ ] All workstreams A to I merged, CI green, e2e tests cover sign-in, bot
      creation, save on Free and Pro, upgrade, credits top-up.
- [ ] Every amount in copy matches section 3.
- [ ] Every public page prerendered, in the sitemap, with valid structured
      data, Lighthouse 95 or more.
- [ ] Docs cover every block; help page and support server live.
- [ ] Cost guards set to amounts the owner approved.
- [ ] Stripe live mode tested with a real payment and refund.
- [x] Database restore tested from backup.
- [ ] Terms and privacy updated.
