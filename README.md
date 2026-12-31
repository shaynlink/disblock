# Disblock

Build Discord bots with blocks. Disblock hosts them.

Visit [disblock.org](https://disblock.org) to discover the product, its
templates and its public tools.

A user signs in with Discord, pastes a bot token, and assembles the bot's
behaviour in a block editor: slash commands, buttons, modals, server events,
schedules and incoming webhooks as triggers; replies, messages, reactions,
roles, moderation and server settings as actions; conditions, loops and
variables saved per member or per server. Saving pushes the slash commands to
Discord and swaps the new program into the running bot, without reconnecting
it. Once a bot has a test environment, saves go live there, and production
changes only when test is promoted.

![The block editor: a /ping command on the canvas and its Discord preview](docs/images/editor.png)

## Features

- **348 blocks** over the Discord platform: slash, user and message commands,
  buttons, select menus and modals; member, message, reaction, channel, role,
  thread and server events; embeds, threads, emojis, stickers, AutoMod rules,
  scheduled events, webhooks and server settings. Messages take embeds or a
  layout: containers, sections, image galleries and separators.
- **Logic and state**: conditions, exact decimal math, text and CSV helpers,
  variables per run, bot, server, channel, member, user or message with
  expiry, scores and leaderboards, warnings of members, atomic storage transactions and mutexes,
  cooldowns.
- **Flow control**: subflows, custom events with payloads, bounded `for each`
  loops, parallel branches, retries with exponential backoff, timeouts,
  debounce, try/catch, and sampling.
- **Time**: triggers on a fixed interval or at a precise timestamp, and durable
  tasks scheduled and cancelled from blocks.
- **The outside world**: HTTPS requests with JSON bodies, Bearer or Basic
  auth, timeouts and retry policies; incoming webhooks at
  `{WEBHOOK_URL}/webhooks/{environment}/{name}` with optional HMAC-SHA256 signatures and a
  custom response; encrypted per-environment secrets (`{secret:NAME}`) that only
  reach outbound requests.
- **Images**: an image editor with layers, shapes, texts and formulas. Blocks give an
  image its arguments, and the bot draws it: rank cards, progress bars, welcome banners.
- **Editor**: blocks shaped by the value they hold, a text editor with Discord
  formatting that suggests the variables available at that point and explains
  those that are not, drafts saved as you work, live Discord preview, a simulator with saved test scenarios,
  validation on the faulty block, missing intents detected before saving,
  version history with one-click restore, comments and collapsible regions,
  a library of reusable helpers, Cmd+K search by name or meaning, variable
  rename everywhere, and an English and French interface.
- **Hosting**: commands, buttons and modals run over Discord's HTTP
  interactions; each enabled bot also keeps a gateway session for its
  presence, with only the intents its event triggers need. Each bot's activity page shows its runs, errors and
  top triggers; blocks can also count custom metrics and DM the owner on
  failure.
- **Plans**: Free, Nano, Starter, Pro, Ultra and Max per bot, with prepaid credits once a
  bot passes its monthly DCU, the unit the plans count: one per run, and more for
  large generated images (see [docs/v1-blueprint.md](docs/v1-blueprint.md#3-decisions-single-source-of-truth)).
- **API access**: other applications connect to an account through OAuth 2.1,
  and scripts use personal tokens. Both are limited to the permissions and bots
  the account chooses, and revoked from its page. The public API reads bots,
  checks and saves programs, and deploys them; the `disblock` command does the
  same from a terminal, and Claude Code, Codex and ChatGPT through its MCP
  server. Deploying to production is a permission of its own. In the editor, the
  browser's own assistant can change the blocks through WebMCP; only the user
  saves. See [docs/api-access.md](docs/api-access.md).
- **Public site**: pricing, templates, a block reference generated from the
  editor's catalog, a help center, and free Discord tools under `/tools`
  (embed builder, permissions calculator, timestamp generator, formatting
  preview), prerendered in English and French.

## Examples

Every bot is a set of triggers, each followed by the actions it runs. The
editor previews the Discord messages as you build, and the simulator runs a
trigger with sample values before you save. The examples below write the
blocks as text.

**Ping command**: the bot shown above.

```
when /ping is used                 description: "Check that the bot is alive"
  reply "Pong! 🏓"                 only visible to them: no
```

**Welcome message**: greet new members in a channel.

```
when a member joins
  send message in #general: "Welcome {user.mention}!"
  add role "Member"
```

**Ticket command**: open a private channel on demand.

```
when /ticket is used
  create channel "ticket-{user.name}" in category "Tickets"
  reply "Your ticket is open: {created.channel}"   only visible to them: yes
```

**Levels**: count messages per member and announce new levels.

```
when a message is sent
  add 1 to member variable "xp"
  if member variable "xp" is a multiple of 100
    reply "{user.mention} gained a level!"
```

**Webhook relay**: post a signed external event in a channel.

```
when webhook "deploys" is received          signature: HMAC-SHA256
  send message in #releases: "Deployed {webhook.json.version}"
  respond to webhook with status 204
```

**Reminder**: schedule a durable task from a command.

```
when /remind is used
  schedule custom event "remind" at Unix timestamp {option.when}
    with payload { "text": "{option.text}" }
    store task ID in member's variable "reminder_task"
  reply "I'll remind you."                 only visible to them: yes

when custom event "remind" is emitted
  send message in #general: custom event payload at "text"
```

The task is stored in Postgres, so it still fires after a restart or a
deploy.

The editor's **Templates** button inserts ready-made versions of these bots
(welcome, moderation, reaction roles, tickets, levels, verification), each
marked Free or Starter+.

## Screenshots

| Your bots | Bot overview |
| --- | --- |
| ![The list of bots with their status](docs/images/bots.png) | ![A bot's overview: its triggers, information and recent runs](docs/images/overview.png) |

| Activity and usage |
| --- |
| ![Usage analytics: runs, error rate, daily runs and top triggers](docs/images/activity.png) |

The screenshots come from the dev mock (`cd web && pnpm dev`, then open
<http://localhost:5173/?mock=1>), which needs no Discord application or
database.

## Architecture

```
Cloudflare Worker  ──  web app (React + Blockly), prerendered public pages,
                       /api/*, /interactions/* and /.well-known/oauth-*
                       proxied to Fly.io
Fly.io             ──  crates/server: Axum API, signed Discord interactions,
                       incoming webhooks (served directly on their own
                       origin, WEBHOOK_URL), durable tasks, and every bot's
                       gateway connection
Neon               ──  Postgres
Cloudflare R2      ──  Cloud images: uploaded by the browser with a signed,
                       short-lived URL, checked then served by the API
```

| Path | What it is |
| --- | --- |
| `crates/program` | Program format, validation against Discord's limits (`crates/program/fixtures/discord_limits.json` is shared with the web app), and a pure interpreter that plans effects and variable writes. No I/O. |
| `crates/core` | What the bot runtime and the HTTP server share: errors, plans, encryption, credits, cost guards, and the events outgoing webhooks tell. |
| `crates/runtime` | Runs the bots: gateway sessions (twilight), program execution, Discord and outgoing HTTP calls, scheduled tasks, batched execution history. |
| `crates/cli` | The `disblock` command: reads bots, checks, saves and deploys programs, follows runs and manages outgoing webhooks through the public API. |
| `plugins/disblock` | The plugin for Claude Code and Codex: the MCP server's address and the skills. `.claude-plugin` and `.agents/plugins` list it for their installers. |
| `crates/server` | API, Discord login, OAuth server, public API and MCP server, encrypted bot tokens and secrets, HTTP interactions, incoming and outgoing webhooks, Cloud images, Stripe billing. |
| `migrations` | SQL schema, applied by `disblock-server migrate` before each deploy. |
| `web` | Vite+ React app, the Blockly editor, the public site, `/tools`, and `worker/` for Cloudflare. |
| `web/vendor` | The `@liliadb/wasm` build the editor uses, until it is published on npm. |
| `discord-capabilities.json` | Registry of the Discord platform capabilities each block relies on. |
| `plan-grid.json` | The plan limits shown on the public site, checked against the server's by a test. |

Notes on the runtime:

- One process hosts every bot. Interactions arrive over HTTP, verified with
  the application's Ed25519 key. A bot holds a gateway session only when its
  program has an event trigger or a scheduled task, or when its owner chose a
  presence. The session has the intents its program needs and nothing more
  (the base intents when it has no event trigger); events nobody uses are
  skipped before parsing.
- Bot tokens and secrets are encrypted with AES-256-GCM, bound to the bot's
  id (and to the secret's name).
- User content can only mention users, never `@everyone` or roles.
- Cloud images never pass through the API on their way in: the browser reduces
  them and uploads to `incoming/` in R2 with a signed URL, valid for 5 minutes
  and for that size and type only. The server then reads the file, checks its
  real type, weight and dimensions, copies only the parts that draw the
  picture (no metadata survives) and only then stores it. Programs name an
  image by its id (`media:<id>`), and a bot reads only its own images, within
  the memory budget of drawn images.
- Incoming webhooks answer only on `WEBHOOK_URL`, a host that never receives
  the app's session cookie, and their responses, written by bot programs, are
  sandboxed (`Content-Security-Policy: sandbox`, `nosniff`, no `Set-Cookie`).
- Run **one** Fly machine: a second one would answer every event twice.

Notes on the editor's browser storage, kept in [LiliaDB](https://github.com/shaynlink/liliadb)
(WebAssembly, persisted in OPFS by a dedicated worker, `web/src/lib/localStore.ts`):

- key/value: canvas preferences; JSON documents: a local copy of each bot's draft,
  pruned after 30 days with a SQL query. The draft is also saved in Postgres
  (`bot_drafts`, one per bot), so it survives the browser and follows the user to
  another device; the most recent of the two is opened;
- full-text (BM25) and vector search fused by Reciprocal Rank Fusion: the Cmd+K
  search over blocks, snippets, templates, placeholders and help articles. One
  vector finds misspelt names (character trigrams); another finds what a query
  means, in French or English, from static word vectors distilled once from a
  multilingual model (`web/scripts/embeddings/`), with no model in the browser;
- graph: the workspace's trigger → subflow → variable dependencies, so the outline
  shows which triggers use each subflow and variable, the editor warns about
  subflows no trigger runs, and a variable can be renamed everywhere at once.

The OPFS database belongs to one tab at a time: a second editor tab falls back to
memory, without the first tab's preferences, and works from the server's draft.
Apart from drafts, nothing in it is sent to the server.

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/api-access.md](docs/api-access.md) | OAuth server, personal tokens, permissions, the public API, the `disblock` command, the MCP server and its plugin, the editor's tools for the browser's assistant (WebMCP) |
| [ROADMAP.md](ROADMAP.md) | What is done, what is next, and the order of the work. |
| [CHANGELOG.md](CHANGELOG.md) | Version notes and the V1 development history. |
| [docs/releases.md](docs/releases.md) | Prepare a product version and publish verified release notes to GitHub and the blog. |
| [docs/v1-blueprint.md](docs/v1-blueprint.md) | The V1 definition, plans and prices, workstreams A to I and their status, and the release checklist. |
| [docs/operations.md](docs/operations.md) | CI/CD, staging, billing setup, public site delivery, cost guards, Sentry, backups, restore drills and incidents. |

## Local development

Requirements: Rust 1.98+, Node 26+, pnpm, Docker, `sqlx-cli`.

1. Create a Discord application for the login at
   <https://discord.com/developers/applications>, and add
   `http://localhost:5173/api/auth/callback` to **OAuth2 → Redirects**.
2. Configure and start the database:

   ```bash
   cp .env.example .env    # then fill DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET
   openssl rand -base64 32 # paste as ENCRYPTION_KEY
   docker compose up -d
   ```

3. Apply the migrations, then run the API and the web app:

   ```bash
   set -a; source .env; set +a; cargo run -p disblock-server -- migrate
   ```

   ```bash
   set -a; source .env; set +a; cargo run -p disblock-server
   ```

   The server refuses to start on a schema older than the build expects.

   ```bash
   cd web && pnpm install && pnpm dev
   ```

4. Open <http://localhost:5173>.

### One-command development mode

Once `.env` is configured, the root command starts local Postgres, applies migrations,
starts the API with Rust hot reload, and starts the Vite development server with HMR:

```bash
pnpm dev
```

It runs the Rust development build with backtraces enabled and preserves the `RUST_LOG`
level from `.env`.

`pnpm dev -- --profile` also produces `.dev/disblock-dev.jsonl`: a structured event
stream designed for an LLM or a diagnostic tool. It records API and web process trees,
CPU, RAM, per-process network byte counters on macOS, system GPU utilisation when the OS
exposes it, and periodic native API samples in `.dev/profiles/`. Add `--verbose` for
watcher diagnostics and trace-level server logs. Use `pnpm dev -- --help` for the full
option list.

To start only the disposable local PostgreSQL container and print the connection
string for SQLx tests (without requiring a `.env` or starting the web/API stack), run:

```bash
pnpm dev -- --database-only
```

### On Oasys, without Docker

[Oasys](https://github.com/shaynlink/oasys) can run the whole stack on an Apple
Silicon Mac, in micro-VMs and without Kubernetes: the API, the web app and a
Postgres database of its own. It needs a version with the native engine. Add
`https://disblock.oasys/api/auth/callback` to the Discord application's
**OAuth2 → Redirects**, fill the two `DISCORD_` values of `.env`, then run:

```bash
pnpm dev:oasys
```

The app is at <https://disblock.oasys> and incoming webhooks at
<https://hooks.disblock.oasys>. The HCL manifest owns source synchronization,
writable build caches, dependency installation, readiness checks and the
`build → migrate → run` loop; Ctrl+C only stops source synchronization. The
first start compiles the whole server. New or changed SQL queries still need
`cargo sqlx prepare --workspace`. Discord cannot reach a `.oasys` host, so
commands and buttons do not arrive there without a tunnel. After `pnpm dev:oasys`
is running, use `oasys tunnel quick discord --file oasys.hcl`; it prints a
temporary `trycloudflare.com` URL. Set Discord's Interactions Endpoint URL to
that URL followed by `/interactions` in the Developer Portal. The URL changes
whenever the tunnel stops, so repeat that manual update for each development
session.

The private admin API is bound only to `127.0.0.1:18081` while Oasys is
running; it has no public route. After provisioning your own local admin token
through the existing Disblock controls, run `pnpm admin:oasys` to open the
admin UI and proxy it to that private listener.

In a second terminal, run `pnpm watch:secrets:oasys` when editing `.env`.
It restarts only the API, which uses them; generated encryption material is
retained.

`oasys native status` and `oasys native logs disblock-dev -f` show what runs. It
goes on after Ctrl+C: `oasys native down` stops it.

If `disblock-dev` already ran on Kubernetes, follow "Moving a project from
Kubernetes" in the Oasys README. Copy `ENCRYPTION_KEY` before the first start:
bot tokens in the database cannot be read without it.

For a second Git worktree, use this branch-local loop instead of `pnpm
dev:oasys`:

```bash
pnpm dev:branch:oasys
# in another terminal, after the generated manifest exists
pnpm watch:branch:secrets:oasys
```

It creates an ignored `oasys.branch.yaml` with a branch-specific environment,
an empty database, separate generated secrets and free loopback ports. Public
UI routes, Discord routers and the Quick Tunnel are intentionally removed: this
prevents a feature branch from receiving live Discord deliveries. Use regular
`pnpm dev:oasys` when you need the shared local Discord tunnel.

To start from the data of `disblock-dev`, generate the manifest once with
`oasys branch split --file oasys.hcl --force --clone-data`, then run
`oasys dev --file oasys.branch.yaml`. Bot tokens stay unreadable in the copy.
Adding `--import-secrets` copies the encryption key too, and the branch then
runs the same bots as `disblock-dev`: Discord would send both every event.

### Production admin through Oasys SSO

`pnpm admin:production:oasys` serves <https://admin.disblock.oasys>. It is
protected by the sign-in of Oasys and proxies its private `/admin` calls through
a Fly WireGuard tunnel to `disblock-api` production; the browser never receives
the admin or Fly token. It therefore displays the production provider monitors,
not the local environment, and runs in one of its own, `disblock-admin`.

Before starting it, set `ADMIN_TOKEN_PRODUCTION` in `admin/.env.local` and an
app-scoped Fly deploy token in `OASYS_FLY_DEPLOY_TOKEN` in `.env` (create it with
`fly tokens create deploy -a disblock-api --expiry 2160h`). On the first start,
create your account at <https://passkey.oasys/setup>.

If the page opens without data, `oasys native logs disblock-admin/production`
shows whether Fly refused the token. The admin goes on after Ctrl+C: `oasys
native remove disblock-admin` stops it.

Checks (the server tests create throwaway databases on the local Postgres):

```bash
set -a; source .env; set +a
cargo clippy --workspace --all-targets -- -W clippy::pedantic && cargo test --workspace
cd web && pnpm exec vp check && pnpm exec vp test
```

After changing a SQL query, refresh the offline query data used by Docker
builds: `cargo sqlx prepare --workspace`.

### One database per worktree

Every worktree shares the Docker PostgreSQL. Give each branch its own
database: one migrated by another branch records migrations this branch does
not have, or the same versions with other contents, and `migrate` then refuses
to run (`different checksum`). For a branch named `my-branch`:

```bash
docker compose exec postgres createdb -U disblock disblock_my_branch
```

Then point `DATABASE_URL`, `MIGRATION_DATABASE_URL` and
`ADMIN_TOKEN_DATABASE_URL` in that worktree's `.env` at
`postgres://disblock:disblock@localhost:5433/disblock_my_branch`, and apply the
migrations. Drop the database with the worktree:
`docker compose exec postgres dropdb -U disblock disblock_my_branch`.

Migrations are append-only: never edit or renumber one that is on `main`, and
give a new one a version after `main`'s latest. CI enforces both with
`scripts/check-migrations.sh`, which you can run before pushing. The one
exception: when two merged pull requests used the same version, the migration
merged second moves, unchanged, to a later one.

## Deploy

For CI/CD, staging, Sentry, health alerts, encrypted backups and restoration
drills, see [the operations runbook](docs/operations.md) before the first
deployment.

### 1. Neon

Create a project in AWS US East, next to the Fly region (`iad`) and Discord.
Use **direct** connection strings (not the
`-pooler` ones) with `sslmode=require`, and two roles:

- the owner (`neondb_owner`) for `MIGRATION_DATABASE_URL`: only
  `disblock-server migrate` uses it, run by Fly before each deploy;
- `disblock_app` for `DATABASE_URL`: rows only, no schema changes (and read-only + `last_used_at` on `admin_tokens`);
- `disblock_token_admin` for `ADMIN_TOKEN_DATABASE_URL`: CLI-only provisioning of `admin_tokens` (see `docs/operations.md`).

```sql
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON DATABASE neondb FROM PUBLIC;
CREATE ROLE disblock_app LOGIN PASSWORD '<generated>' CONNECTION LIMIT 20;
GRANT CONNECT ON DATABASE neondb TO disblock_app;
GRANT USAGE ON SCHEMA public TO disblock_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO disblock_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO disblock_app;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO disblock_app;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO disblock_app;
ALTER ROLE disblock_app SET statement_timeout = '10s';
ALTER ROLE disblock_app SET idle_in_transaction_session_timeout = '30s';
```

`scripts/configure-secrets.sh staging|production` sets missing secrets and
variables on GitHub, Fly and Cloudflare, asking only for values that are not
already configured. Use `--only stripe` for a billing-only run, `--skip` with
comma-separated sections (for example, `--skip cloudflare,sentry`) to omit a
provider, and `--overwrite` to explicitly edit existing mutable values. A
`--tag name` suffix identifies a newly created Fly deploy token; it does not
tag secret values. Run `scripts/configure-secrets.sh --help` for the complete
section list and examples.

### 2. Fly.io

```bash
fly launch --no-deploy --copy-config --name disblock-api --region iad
fly secrets set \
  DATABASE_URL='postgres://…neon.tech/neondb?sslmode=require' \
  PUBLIC_URL='https://your-domain' \
  DISCORD_CLIENT_ID='…' \
  DISCORD_CLIENT_SECRET='…' \
  ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  ORIGIN_SECRET="$(openssl rand -hex 32)" \
  STRIPE_SECRET_KEY='sk_live_…' \
  STRIPE_WEBHOOK_SECRET='whsec_…' \
  STRIPE_PRICE_NANO_MONTH='price_…' STRIPE_PRICE_NANO_YEAR='price_…' \
  STRIPE_PRICE_STARTER_MONTH='price_…' STRIPE_PRICE_STARTER_YEAR='price_…' \
  STRIPE_PRICE_PRO_MONTH='price_…' STRIPE_PRICE_PRO_YEAR='price_…' \
  STRIPE_PRICE_ULTRA_MONTH='price_…' STRIPE_PRICE_ULTRA_YEAR='price_…' \
  STRIPE_PRICE_MAX_MONTH='price_…' STRIPE_PRICE_MAX_YEAR='price_…' \
  STRIPE_PRICE_CREDITS_5='price_…' STRIPE_PRICE_CREDITS_10='price_…' \
  STRIPE_PRICE_CREDITS_20='price_…'
fly certs add hooks.your-domain
fly deploy
fly scale count 1
```

Cloud images also need `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and
`R2_SECRET_ACCESS_KEY` ([docs/operations.md](docs/operations.md#cloud-images)).
Without them the Cloud page is hidden and the rest works; setting only some of
them is refused at startup.

Set `WEBHOOK_URL` in `fly.toml` to `https://hooks.your-domain`, and point that
name at the Fly app (a DNS-only `CNAME` to `disblock-api.fly.dev`, not
proxied by Cloudflare). It must not be the app's own host.

Keep `ENCRYPTION_KEY` somewhere safe: losing it makes every stored bot token
unreadable.

### 3. Stripe Billing

The plans and their prices are set in `crates/core/src/plans.rs` (section 3
of [docs/v1-blueprint.md](docs/v1-blueprint.md)). In Stripe, tax included:

- five products, Nano, Starter, Pro, Ultra and Max, each with a monthly and a
  yearly recurring price: €1.99 and €20 (`STRIPE_PRICE_NANO_MONTH`,
  `STRIPE_PRICE_NANO_YEAR`), €3.99 and €40 (`STRIPE_PRICE_STARTER_…`), €7.99
  and €80 (`STRIPE_PRICE_PRO_…`), €15.99 and €160 (`STRIPE_PRICE_ULTRA_…`),
  €31.99 and €320 (`STRIPE_PRICE_MAX_…`);
- one "Disblock credits" product with three one-time prices, €5, €10 and €20
  (`STRIPE_PRICE_CREDITS_5`, `_10`, `_20`).

In test mode, `scripts/stripe-test-setup.sh` creates all of them (it reuses
what already exists), lets the Customer Portal switch tiers, and prints the
thirteen `STRIPE_PRICE_*` lines for `.env`. The server refuses to start with
only some of them: set the new ones before deploying a version that adds a plan.

Configure a Stripe webhook endpoint at `https://your-domain/api/stripe/webhook`
with the `checkout.session.completed`,
`checkout.session.async_payment_succeeded`, `customer.subscription.created`,
`customer.subscription.updated`, and `customer.subscription.deleted` events.
Store its signing secret as `STRIPE_WEBHOOK_SECRET`. In the Customer Portal
settings, allow customers to switch plans between the ten subscription prices,
so a paid bot changes tier there (see [docs/operations.md](docs/operations.md)).

The API creates hosted Checkout sessions and Customer Portal sessions; it never
exposes Stripe secret keys to the browser. Plans and credits are only granted
from signed, idempotently-recorded webhooks. Leaving every Stripe variable
unset keeps billing disabled for local development; setting only some of them
is refused at startup.

### 4. Cloudflare

Set `API_ORIGIN` in `web/wrangler.jsonc` to the Fly app URL, and give the
Worker the same `ORIGIN_SECRET` as Fly so rate limits apply per browser
rather than per Cloudflare egress address (`cd web && pnpm exec wrangler
secret put ORIGIN_SECRET`). Then:

```bash
cd web && pnpm run deploy
```

Attach your domain to the `disblock` worker, and add
`https://your-domain/api/auth/callback` to the Discord application's OAuth2
redirects.

### 5. Legal identity

Before publishing the service, set these build-time variables for the web app:
`VITE_LEGAL_PUBLISHER`, `VITE_LEGAL_FORM`, `VITE_LEGAL_ADDRESS`,
`VITE_LEGAL_REGISTRATION`, `VITE_LEGAL_VAT`, and
`VITE_LEGAL_PUBLICATION_DIRECTOR`. They populate `/legal` and deliberately
show a visible placeholder when absent; do not publish with placeholders.

`VITE_LEGAL_EMAIL` is optional: a public contact address, shown on `/legal`,
`/privacy` and `/help` and written in `/.well-known/security.txt`. Without it,
the pages leave it out and that file does not exist.

The deploy workflow builds the site with the GitHub variables of its
environment, named without the `VITE_` prefix (`LEGAL_PUBLISHER`, …, plus
`LEGAL_EMAIL`, `SITE_URL`, `SUPPORT_DISCORD_URL` and `STATUS_PAGE_URL`);
`scripts/configure-secrets.sh` sets them. A production deploy fails before
anything ships while `SITE_URL` or one of the legal variables is empty.

### Sentry

Errors, traces, logs, metrics and Session Replay go to the `disblock-server`
and `disblock-web` projects of the `nvbes` organization.

- Fly: `fly secrets set SENTRY_DSN=<disblock-server DSN>`. The environment
  comes from `fly.toml` / `fly.staging.toml`, the release from the commit.
- GitHub: secret `SENTRY_AUTH_TOKEN` (an org token able to write releases),
  and variable `SENTRY_WEB_DSN` (the `disblock-web` DSN).

Each deploy builds the web app with hidden source maps, uploads them to Sentry
and deletes them before publishing, then records one release for both
projects, linked to its commits, with a deploy for the target environment.
Locally, put `SENTRY_DSN` in `.env` and `VITE_SENTRY_DSN` in `web/.env.local`.

