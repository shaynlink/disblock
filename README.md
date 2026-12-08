# Disblock

Build Discord bots with blocks. Disblock hosts them.

A user signs in with Discord, pastes a bot token, and assembles the bot's
behaviour in a block editor: slash commands, member joins and message triggers,
with replies, messages, reactions and roles as actions, conditions, and
variables saved per member or per server. Saving pushes the slash
commands to Discord and swaps the new program into the running bot, without
reconnecting it.

![The block editor: a /ping command on the canvas and its Discord preview](docs/images/editor.png)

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

The editor's **Templates** button inserts ready-made versions of these bots
(welcome, moderation, reaction roles, tickets, levels).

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
Cloudflare Worker  ──  web app (React + Blockly), and /api/* proxied to Fly.io
Fly.io             ──  crates/server: Axum API + every bot's gateway connection
Neon               ──  Postgres
```

| Path | What it is |
| --- | --- |
| `crates/program` | Program format, validation against Discord's limits, and a pure interpreter that plans effects and variable writes. No I/O. |
| `crates/server` | API, Discord login, encrypted bot tokens, bot runtime (twilight), batched execution history. |
| `migrations` | SQL schema, applied at startup. |
| `web` | Vite+ React app, the Blockly editor, and `worker/` for Cloudflare. |
| `web/vendor` | The `@liliadb/wasm` build the editor uses, until it is published on npm. |

Notes on the runtime:

- One process hosts every bot. Each bot gets the gateway intents its program
  needs and nothing more; events nobody uses are skipped before parsing.
- Bot tokens are encrypted with AES-256-GCM, bound to the bot's id.
- User content can only mention users, never `@everyone` or roles.
- Run **one** Fly machine: a second one would answer every event twice.

Notes on the editor's browser storage, kept in [LiliaDB](https://github.com/shaynlink/liliadb)
(WebAssembly, persisted in OPFS by a dedicated worker, `web/src/lib/localStore.ts`):

- key/value: canvas preferences; JSON documents: unsaved drafts per bot, pruned
  after 30 days with a SQL query;
- full-text (BM25) and vector search fused by Reciprocal Rank Fusion: the Cmd+K
  search over blocks, snippets, templates, placeholders and help articles. One
  vector finds misspelt names (character trigrams); another finds what a query
  means, in French or English, from static word vectors distilled once from a
  multilingual model (`web/scripts/embeddings/`), with no model in the browser;
- graph: the workspace's trigger → subflow → variable dependencies, so the outline
  shows which triggers use each subflow and variable, the editor warns about
  subflows no trigger runs, and a variable can be renamed everywhere at once.

The OPFS database belongs to one tab at a time: a second editor tab falls back to
memory, without the first tab's drafts and preferences. Nothing in it is sent to
the server.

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

Checks (the server tests create throwaway databases on the local Postgres):

```bash
set -a; source .env; set +a
cargo clippy --workspace --all-targets -- -W clippy::pedantic && cargo test --workspace
cd web && pnpm exec vp check && pnpm exec vp test
```

After changing a SQL query, refresh the offline query data used by Docker
builds: `cargo sqlx prepare --workspace`.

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

`scripts/configure-secrets.sh staging|production` then sets every secret on
GitHub, Fly and Cloudflare, asking for the values only you know.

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
  STRIPE_PRICE_PRO_MONTH='price_…' STRIPE_PRICE_PRO_YEAR='price_…' \
  STRIPE_PRICE_ULTRA_MONTH='price_…' STRIPE_PRICE_ULTRA_YEAR='price_…' \
  STRIPE_PRICE_MAX_MONTH='price_…' STRIPE_PRICE_MAX_YEAR='price_…' \
  STRIPE_PRICE_CREDITS_5='price_…' STRIPE_PRICE_CREDITS_10='price_…' \
  STRIPE_PRICE_CREDITS_20='price_…'
fly deploy
fly scale count 1
```

Keep `ENCRYPTION_KEY` somewhere safe: losing it makes every stored bot token
unreadable.

### 3. Stripe Billing

The plans and their prices are set in `crates/server/src/plans.rs` (section 3
of [docs/v1-blueprint.md](docs/v1-blueprint.md)). In Stripe, tax included:

- three products, Pro, Ultra and Max, each with a monthly and a yearly
  recurring price: €6 and €60 (`STRIPE_PRICE_PRO_MONTH`, `STRIPE_PRICE_PRO_YEAR`),
  €20 and €200 (`STRIPE_PRICE_ULTRA_…`), €50 and €500 (`STRIPE_PRICE_MAX_…`);
- one "Disblock credits" product with three one-time prices, €5, €10 and €20
  (`STRIPE_PRICE_CREDITS_5`, `_10`, `_20`).

In test mode, `scripts/stripe-test-setup.sh` creates all of them (it reuses
what already exists), lets the Customer Portal switch tiers, and prints the
nine `STRIPE_PRICE_*` lines for `.env`.

Configure a Stripe webhook endpoint at `https://your-domain/api/stripe/webhook`
with the `checkout.session.completed`,
`checkout.session.async_payment_succeeded`, `customer.subscription.created`,
`customer.subscription.updated`, and `customer.subscription.deleted` events.
Store its signing secret as `STRIPE_WEBHOOK_SECRET`. In the Customer Portal
settings, allow customers to switch plans between the six subscription prices,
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
`VITE_LEGAL_REGISTRATION`, `VITE_LEGAL_VAT`, `VITE_LEGAL_EMAIL`,
`VITE_LEGAL_PHONE`, `VITE_LEGAL_PUBLICATION_DIRECTOR`, and
`VITE_LEGAL_CONSUMER_MEDIATOR`. They populate `/legal` and deliberately show a
visible placeholder when absent; do not publish with placeholders.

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

