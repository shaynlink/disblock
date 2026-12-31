# Operations runbook

This repository has five operational workflows. They are intentionally
configuration-only until the required GitHub environments, credentials and
external accounts are configured; no production service is touched by merging
these files.

| Capability | Implementation | Trigger |
| --- | --- | --- |
| Verification | `.github/workflows/ci.yml` | Pull requests and `main` |
| Runner probe | `.github/workflows/runner-probe.yml` | Started by the CI workflow |
| Staging and promotion | `.github/workflows/deploy.yml` | Successful `main` CI; manual production promotion |
| Availability alerts | `.github/workflows/health.yml` | Every 15 minutes |
| Backup and restoration | `.github/workflows/database-backup.yml`, `restore-drill.yml` | Daily 03:17 UTC; manual restore drill |

## Runners

The Rust, web, admin, alerts and advisory jobs of CI run on
[Oasys](https://github.com/shaynlink/oasys), on the maintainer's Mac, when it is
available. Each job gets an ephemeral arm64 Linux VM with 4 CPUs and 8 GiB of
memory, two at a time. Declare the runner once with `pnpm runner:oasys`; it
reads the keys of the GitHub App from `../../oasys/.env`, and the App must be
installed on this repository. `oasys native status` then shows
`disblock-ci/oasys-ci`, and `oasys native remove disblock-ci` removes it.

GitHub cannot fall back from a self-hosted runner by itself, so the first job of
CI starts the **Runner probe** workflow on Oasys
([`choose-runner.sh`](../scripts/choose-runner.sh)). If it does not succeed within
60 seconds, because the Mac is off or both VMs are busy, the probe is cancelled
and every job runs on GitHub. The probe is started from `main`.

The choice is made once per run. If the Mac goes away afterwards, cancel the run
if needed and re-run it: a re-run always uses GitHub.

These never run on Oasys:

- the server image, its release and every deployment, which hold production
  credentials or need amd64;
- pull requests from forks and from Dependabot.

The repository is public and a fork can edit the workflow it runs, so the
condition in `ci.yml` does not stop a hostile one: the approval required in
**Settings → Actions → General → Approval for running fork pull request
workflows** does. Set it to **Require approval for all external contributors**,
and read the workflow changes of a fork before approving. A VM can reach the Mac
and the Internet, but not the applications Oasys runs.

## Server image

CI builds the server image once per commit of `main`, next to the lints and the
tests, and pushes it to `ghcr.io/shaynlink/disblock-server` as
`candidate-<commit>`. When every job passed, the `release` job also names it
`<commit>`. The deploy workflow only takes images named that way, copies the
same manifest to the target app's Fly registry and deploys it: staging and
production run the same binary, and Fly compiles nothing.

Only the latest commit of `main` matters: a push cancels the CI still running for
the previous commit, and a new staging deployment cancels the one in progress.
Production deployments are never cancelled halfway. A commit whose CI was
cancelled has no image, so it cannot be deployed: deploy a later one, or re-run
its CI once the newer run is over. That re-run also deploys it to staging.

## Production releases

Follow [the release guide](releases.md) to prepare a stable version, check the
bilingual notes and promote a commit. Each new production SHA needs a new
product version. The Deploy workflow verifies both services and both blog
languages before tagging the commit on GitHub.

## Roll back

Run the **Deploy** workflow with the target and, as `version`, the full hash of
the commit to go back to:

```bash
gh workflow run deploy.yml -f target=production -f version=<commit>
```

It deploys the image CI built for that commit and rebuilds the web app from it.
The database keeps its newer schema: `migrate` accepts migrations the older
image does not know. Check first that the older release works with them; a
dropped or renamed column needs a new release instead. Commits older than the
first image in the registry cannot be deployed this way.

## One-time setup

Create GitHub Environments named `staging`, `production` and `restore-drill`.
Require approval for `production` and `restore-drill`; this makes production
promotion and a destructive restore explicit actions.

For each deployment environment, configure these GitHub Environment values:

| Name | Kind | Meaning |
| --- | --- | --- |
| `FLY_API_TOKEN` | Secret | Deploy-only Fly token, scoped to the matching app. |
| `FLY_APP` | Variable | Fly application name (`disblock-api-staging` or `disblock-api`). |
| `HEALTH_URL` | Variable | Direct public API origin, without `/api/health`. |
| `CLOUDFLARE_API_TOKEN` | Secret | Token able to deploy only the matching Worker. |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Account hosting that Worker. |
| `OPS_ALERT_WEBHOOK_URL` | Secret | Slack-compatible or Discord webhook for operational failures. |

The staging app needs its own Neon branch/database, Discord OAuth application,
Discord bot tokens, Stripe **test-mode** credentials, and Sentry project/DSN.
Never copy production tokens or `ENCRYPTION_KEY` to staging. Configure all Fly
secrets in each app before the first deployment; `fly.staging.toml` only holds
non-secret runtime settings.

Incoming webhooks are served from `WEBHOOK_URL` (in `fly.toml` and
`fly.staging.toml`), never from the app's host: bot programs write those
responses, so they must not run where the session cookie is sent. Production
uses `hooks.disblock.org`, a DNS-only `CNAME` to `disblock-api.fly.dev` with
its certificate from `fly certs add hooks.disblock.org`; staging uses its Fly
origin directly. The server refuses webhook requests under any other host.

At repository scope, set `PRODUCTION_HEALTH_URL` for the scheduled probes. It
should be the direct Fly origin so an unhealthy worker cannot mask a failed API.
Staging has no probe: it would wake the machine every 15 minutes.

Before the first production promotion, run `pnpm production-readiness
--preflight`. It reads only GitHub and Fly resource metadata (never secret
values) and requires the deploy workflow's production variables and secrets
plus the runtime's Fly secrets. Run `pnpm production-readiness` after deploy:
it also requires exactly one healthy Fly machine. A non-zero exit is a release
blocker. Add `--json` for a CI-friendly report.

## Private staging

Staging is closed to the public and sleeps when nobody uses it.

- **Access**: a Cloudflare Access application covers
  `disblock-staging.shaynlink.workers.dev` and asks for a one-time code sent to
  the allowed address. Add or remove people in Zero Trust → Access →
  Applications → **Disblock staging**.
- **Open paths**: a second application, **Disblock staging callbacks**, lets
  `/interactions/*` and `/api/stripe/webhook` through, since Discord and Stripe
  cannot sign in. The server checks their signatures.
- **Fly address**: with `PRIVATE_ORIGIN=true`, `disblock-api-staging.fly.dev`
  answers `403` to anything the Worker did not forward, except `/api/health` and
  incoming webhooks (`/webhooks/*`). It relies on `ORIGIN_SECRET`: the server
  does not start without it.
- **Sleep**: Fly stops the machine after a few minutes without a request and
  starts it on the next one, which takes a few seconds. While it is stopped,
  staging bots are offline and their scheduled tasks wait. Discord gives an
  interaction three seconds, so the first command after a pause may fail: open
  the staging site first. A dashboard left open counts as use until it stops
  refreshing, ten minutes after the last input.
- **Command line and assistants**: the `disblock` command and MCP clients cannot
  sign in through Access. Test them locally.

## Public support and status

The canonical public site is [disblock.org](https://disblock.org).

The public support entry points are configured in the **production** GitHub
Environment as visible variables, never secrets:

| Name | Value |
| --- | --- |
| `SUPPORT_DISCORD_URL` | Permanent invite to the Disblock community server (`1427467027928453181`), not Disblock Ops. |
| `STATUS_PAGE_URL` | The public Better Stack status-page URL. |

The web worker reads those values as `VITE_SUPPORT_DISCORD_URL` and
`VITE_STATUS_PAGE_URL` during its build. Once both values are set, promote a
production deployment and open `/help` plus a public page to verify the
Community and Status links. Do not put an invite with temporary membership
limits or a private Better Stack administration URL in either variable.

Better Stack owns the public incident timeline and subscribes the operating
team by e-mail. The public page is `https://disblock.betteruptime.com/`; it
has these two production components:

| Component | Monitor | Incident owner |
| --- | --- | --- |
| Web application | Canonical `SITE_URL` over HTTPS | Web deploy owner |
| API and interactions | `${PRODUCTION_HEALTH_URL}/api/health` over HTTPS | Runtime deploy owner |

Keep Discord automation as a manually updated component: an HTTP probe cannot
prove Discord gateway delivery. Use `Investigating`, `Identified`,
`Monitoring`, then `Resolved` for every public incident, and link the matching
GitHub deployment or health-check run in the first update. Test Better Stack's
notification delivery with its provider test facility; never create a real
outage to test the page.

If both monitors are down immediately after setup, check DNS for the public
site and `fly machines list --app disblock-api` before publishing an incident
update. A monitor is evidence of an outage, not a reason to resolve it or
pause it without fixing the underlying deployment.

The community server keeps `#bienvenue`, `#annonces`, `#showcase` and
`#roadmap`; `#help`, `#feature-requests` and `#bug-reports` are member-write
support channels. Only `Disblock Team` posts in announcements and roadmap.
The `Disblock Support` role receives only the permissions to view these
channels, respond to application commands, and send embeds; it is never an
administrator. Assign it to the planned HTTP-only FAQ bot after creating the
bot application. Its `/help`, `/docs`, `/status` and `/report` commands must
link to the bilingual public docs, status page and support channels.

### Deploy the Disblock FAQ bot

Start a new Free bot from the **Disblock FAQ** template. Set its two public
getting-started URLs, the public Better Stack URL and the `#bug-reports`
channel ID; never use an administration URL or a temporary Discord invite.
The template answers `/help`, `/docs`, `/status` and `/report` ephemerally and
has slash-command triggers only, so it must remain HTTP-only: do not enable a
gateway trigger or a privileged intent.

Connect the dedicated Discord application, set its Interactions Endpoint URL
with the guided Developer Portal flow, then grant the bot only the `Disblock
Support` role. Before announcing it, invoke all four commands in the Disblock
server and confirm that the English and French documentation URLs, status page
and `#bug-reports` channel resolve for a non-staff member. Production is not
deployable until the public DNS and the `disblock-api` Fly machine have been
restored.

## Billing

Stripe products, prices and webhook events are listed in the README ("Stripe
Billing"); staging uses test-mode prices with the same amounts.

- **Tier changes**: a bot that already has a plan changes tier in the Customer
  Portal. In Stripe, Settings → Billing → Customer portal: turn on "Customers
  can switch plans", add the Nano, Starter, Pro, Ultra and Max products with their monthly and
  yearly prices, and prorate. The webhook reads the new tier from the
  subscription's price, so the bot changes plan with the next
  `customer.subscription.updated`.
- **Credits**: a top-up is credited by `checkout.session.completed` once it is
  paid (or by `checkout.session.async_payment_succeeded` for delayed methods),
  once per Checkout Session. Credits are spent automatically, 1,000 executions
  for €0.50, when a bot passes its monthly executions, up to the bot's
  `bots.monthly_credit_cap_cents` when its owner set one (`NULL`: no cap).
  Every change is in `credit_ledger`; this query must return no row:

  ```sql
  SELECT w.user_id FROM credit_wallets w
  LEFT JOIN credit_ledger l ON l.user_id = w.user_id
  GROUP BY w.user_id, w.balance_cents
  HAVING w.balance_cents <> COALESCE(sum(l.delta_cents), 0);
  ```

- **Test mode**: with the Stripe CLI logged in (`stripe login`), run
  `scripts/stripe-test-setup.sh >> .env` to create the products, prices and
  portal settings in test mode; set `STRIPE_SECRET_KEY` to the account's
  `sk_test_…` key. Forward events to a local server with
  `stripe listen --forward-to localhost:8080/api/stripe/webhook` and use its
  signing secret as `STRIPE_WEBHOOK_SECRET`. Then, with the card
  `4242 4242 4242 4242`:
  1. a Free bot subscribes to Nano from its Billing page: the page shows Nano
     and the bot still cannot save a gateway trigger;
  2. the portal switches it to Starter: after `customer.subscription.updated`
     the page shows Starter and the bot can save a gateway trigger;
  3. a €5 top-up from Account → Billing shows a €5.00 balance, once even if
     `stripe events resend` delivers the event again;
  4. canceling in the portal shows the end-of-period notice; after
     `customer.subscription.deleted` the bot is back on Free;
  5. the ledger query above returns no row.

## Cloud images

Images that users import are in a private Cloudflare R2 bucket, one per
environment; their names, sizes and bots are in Postgres (`media`). Setup:

1. Create the bucket, without public access, and an R2 API token with "Object
   Read & Write" on that bucket only.
2. Allow the app's origin to upload. In the bucket's settings, CORS policy:

   ```json
   [
     {
       "AllowedOrigins": ["https://disblock.org"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["*"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   Images are displayed with plain `<img>` requests, which need no CORS rule.
3. Add an object lifecycle rule that deletes objects under `incoming/` after one
   day: uploads that were never completed. The server removes them too.
4. Set `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and
   `R2_SECRET_ACCESS_KEY` on Fly, and `R2_ENDPOINT` as a GitHub variable: the
   web build adds it to the security policy, without which browsers refuse to
   upload. `scripts/configure-secrets.sh production --only storage` does both.

Deleting an image, a bot or an account queues its files in `media_deletions`. A task
empties the queue every hour and retries what failed, so this count stays
near zero:

```sql
SELECT count(*) FROM media_deletions;
```

Database backups do not contain the files. After restoring an older database,
images deleted since then are listed again without their file: they show as
missing, and can be deleted.

Locally, put a development bucket's values in `.env` and allow
`http://localhost:5173` in its CORS policy. Without them, `?mock=1` shows the
Cloud page with sample quotas; the dev server keeps the imported images in memory.

## Public site build

`vp build` prerenders every public page (landing, pricing, templates,
comparison, docs, legal; English and French) from `dist/index.html`, then
writes `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt` and one Open
Graph image per page under `dist/og/`. The images are rendered by
`@takumi-rs/core` (a native module, installed with the dev dependencies) with
the bundled woff2 fonts; the build needs no network. Absolute URLs use
`VITE_SITE_URL`, which defaults to `https://disblock.org`: set it for a
staging build so canonical links and the sitemap point at staging.

### Crawlers

Search engines and AI crawlers are welcome on the public pages, training
included. Two places say so, and they must agree:

- `robotsTxt` in `web/src/seo/build.ts`: one `User-agent: *` group with the
  content signals `search=yes, ai-input=yes, ai-train=yes`. The app's own pages
  and the API are disallowed.
- Cloudflare → **AI Crawl Control**: every crawler allowed, managed
  `robots.txt` and Bot Preference Sync off. Either would write
  `ai-train=no`-style rules over the file above.

IndexNow (Bing, DuckDuckGo, Yandex) learns which pages changed from the
production deployment: `web/scripts/indexNow.ts` compares the sitemap before
and after, so a page is only announced once its date below has changed.
Cloudflare's Crawler Hints stay on for the other files, but send nothing for an
address a Worker answers. `web/public/<key>.txt` proves that the site is ours.

An address that names nothing gets a 404 and the not-found page (`404.html`,
`fr/404.html`). The Worker only answers with the app on the paths of
`isAppPath` (`web/worker/paths.ts`): a test fails when a new view of the app is
missing there. It also redirects HTTP to HTTPS, and paths without their final
slash, for good.

`www.disblock.org` is a proxied record without a server (`100::`): a redirect rule
of the zone sends it to the same path of `disblock.org`, for good (301).

Titles stay within 60 characters and descriptions within 160: a test fails
beyond, because search engines cut them. The home page's structured data
(`organization` in `web/src/seo/pages.ts`) and its questions say that Disblock
is not the older bot of the same name, which search results still mention.

The API server answers its own names (`hooks.disblock.org`, the Fly address)
with a `robots.txt` that disallows everything (`ROBOTS_TXT` in
`crates/server/src/main.rs`). A redirect rule of the zone sends the development
hosts' `robots.txt` there. `bash.disblock.org` is PostHog's proxy: PostHog
writes that file.

Links to public pages come from `publicRoutePath`, which ends them with a slash:
Cloudflare redirects the other form, and a crawler then spends two requests a
page. On the Free plan AI Crawl Control recognizes a crawler by its user agent
alone, so scanners posing as Googlebot count as its failed requests: check the
paths before blaming a rule. It also leaves requests for `robots.txt` out of
each crawler's count.

### AI assistants

Assistants find what Disblock offers without crawling it. Nothing here claims
what does not exist: Disblock has no agent to talk to (A2A), sells nothing to
agents (x402, ACP, UCP) and does not sign its requests (Web Bot Auth).

| Address | What it is | Written by |
| --- | --- | --- |
| Any public page with `Accept: text/markdown`, or its `index.md` | The page as Markdown | `web/src/seo/markdown.ts`, chosen by `web/worker/markdown.ts` |
| `/.well-known/search?q=…`, with `&lang=fr` for French | The best passages of the site, as Markdown | `web/worker/search.ts`, `web/src/search/siteSearch.ts` |
| `/.well-known/api-catalog`, `/.well-known/ai-catalog.json` | The API and the MCP server, for registries | `web/src/seo/agents.ts` |
| `/.well-known/agent-skills/index.json` | The skills of `plugins/disblock/skills` | the build, from the plugin's files |
| `/auth.md` | How to get access to an account's bots | `web/src/seo/agents.ts` |
| `/mcp/server-card` | What the MCP server is | `crates/server/src/mcp.rs` |
| `/.well-known/oauth-protected-resource` | The public API's OAuth metadata, for clients that only know the site's address | `crates/server/src/oauth/mod.rs` |
| `_mcp._agents.disblock.org`, an `SVCB` record | Which host runs the MCP server (DNS-AID) | the zone's DNS |

The home pages name these documents in a `Link` header (`web/public/_headers`),
and every page names the search in its head. The Markdown comes from the
prerendered page: give an element that only makes sense on screen
`data-markdown="skip"`.

The public pages go through the Worker first, so each view is a Worker request:
the Free plan allows 100,000 a day. After adding a public page at a new first
path, add it to `run_worker_first` in both `wrangler*.jsonc`; a test fails until
then. Cloudflare's own Markdown for Agents (Pro plan), Search for Agents and
WebMCP tool packs would do the same work twice: leave them off.

To check a deployment, scan `https://disblock.org` on
[isitagentready.com](https://isitagentready.com).

### Dates and generated files

When a public fact changes, update its date so the sitemap `lastmod` follows:
`PRICING_UPDATED`, `TEMPLATES_UPDATED`, `COMPARE_CHECKED_ON` (after checking
BotGhost's pricing page again), `DOC_UPDATED`, `BLOCK_REFERENCE_UPDATED` and
`LEGAL_UPDATED`.

The block reference (`/docs/blocks/…`) is generated from the editor's catalog
through `web/src/data/blockReference.json`. After adding a block or changing
a block's tooltip, run `pnpm exec vp test -u` in `web/` to regenerate the
file (CI fails while it is out of date), write the block's French description
in `blockReference.fr.ts` (a test checks every block has one), and bump
`BLOCK_REFERENCE_UPDATED` in `blockCategories.ts`.

The editor's search by meaning reads `web/src/search/wordVectors.bin`, word
vectors distilled once from `BAAI/bge-m3`. Words it has no vector for are
still found by full-text and by name, so regenerate it only when the indexed
text changes a lot (many new docs or blocks), or to change the model:

```bash
pnpm exec vpx scripts/embeddings/exportCorpus.ts
```

```bash
uv run scripts/embeddings/distill.py
```

Both run from `web/`. The second downloads the model (about 2.3 GB, kept in
the Hugging Face cache, never committed). Then run `pnpm exec vp test`: the
quality fixtures in `src/search/searchIndex.test.ts` are the floor the new
vectors must keep. The browser re-indexes by itself when the file changes.

The public pages and the app's sidebar link to the community Discord server,
and the help center and the public footer to the status page, when
`VITE_SUPPORT_DISCORD_URL` and `VITE_STATUS_PAGE_URL` are set at build time
(https URLs only; anything else is ignored). The help center also gives the
contact address when `VITE_LEGAL_EMAIL` is set.

The same address goes into `/.well-known/security.txt`, which says where to
report a vulnerability. Each build dates the file to expire 300 days later, so
deploy production at least that often. `hooks.disblock.org` redirects to it
(`security_txt` in `crates/server/src/main.rs`).

## Public site delivery

Each prerendered page preloads what it renders with, so nothing waits on the
app to discover it: the fonts its markup draws with (their Latin files), in
the head ahead of the stylesheet, and its own chunks, which the inline loader
fetches with the app's after the first paint. Each public page and each
language of the documentation is a chunk of its own; hovering, focusing or
touching a link prefetches the page it leads to. Sentry Session Replay loads
once the browser is idle.

`web/public/_headers` makes Workers Static Assets serve `/assets/*` (named
after their content) as `immutable` for a year, and the Open Graph images for
a day. Pages keep the default `max-age=0, must-revalidate` with an ETag, so a
deploy shows at once.

Zone settings to check once in the Cloudflare dashboard, for each zone:

| Setting | Value | Why |
| --- | --- | --- |
| Network → HTTP/3 (with QUIC) | On | Faster connection setup on mobile networks. |
| Network → 0-RTT Connection Resumption | On | Off by default. Only `GET`, `HEAD` and `OPTIONS` use it, and those may be replayed: the API's `GET` routes only read. |
| SSL/TLS → Edge Certificates → TLS 1.3 | On | One round trip fewer than TLS 1.2. |
| Speed → Rocket Loader | Off | It defers inline scripts: the page's loader would no longer start the app after the first paint. |
| Compression | Plan default | Free compresses with Zstandard, Pro and Business with Brotli; a Compression Rule can choose Zstandard on paid plans. |

## Database compute

Neon suspends a compute after five minutes without a query, and bills it (or
counts it against the plan's quota) the rest of the time. Staging and production
are branches of one project: they share that quota, and reaching it stops both.
Background work therefore never polls the database more often than every hour:

- the hourly passes (sessions, history, server counts, waiting list) start
  together, so they wake the compute once;
- a bot's scheduler sleeps until its next pending task is due, and is woken when
  a run stores a new one;
- the outgoing webhooks' worker sleeps until the next attempt is due, and is
  woken when an event is queued or a run fails
  (`crates/core/src/signals.rs`);
- the dashboard stops refreshing in a hidden tab, and after ten minutes without
  any input in a visible one.

`/api/health` does not query the database, since Fly calls it every 15 seconds:
it stays green while the database refuses queries. Those errors reach Sentry.

## Cost guards

The Free plan's capacity is set from the local admin app (`admin/`), which reaches
the API's private `:8081` listener (`fly-local-6pn` on Fly, `127.0.0.1` locally)
through a WireGuard `fly proxy` tunnel. Public `/api/admin/*` routes do not exist
(`404`), and port `8081` is never listed in `[http_service]`. Changes apply at
once and are recorded in `admin_audit`. Defaults and their meaning are in
docs/v1-blueprint.md, section 3.

- **Admin tokens (CLI only)**: admin access uses per-user Bearer tokens stored as
  SHA-256 hashes in `admin_tokens`. There is no HTTP endpoint and no database
  flag (`users.is_admin`) to grant or revoke admin access; tokens are managed
  strictly through the `disblock-server admin-token` CLI using the ultra-limited
  `disblock_token_admin` PostgreSQL role (while the runtime `disblock_app` role
  can only read `admin_tokens` and stamp `last_used_at`). Each admin must have
  signed in once via Discord.

  One-time Neon setup (run as `neondb_owner`):

  ```sql
  CREATE ROLE disblock_token_admin LOGIN PASSWORD '<generated>' CONNECTION LIMIT 5;
  GRANT CONNECT ON DATABASE neondb TO disblock_token_admin;
  GRANT USAGE ON SCHEMA public TO disblock_token_admin;
  GRANT SELECT (id, discord_id, username) ON TABLE users TO disblock_token_admin;
  GRANT SELECT (id, user_id, label, created_at, last_used_at, revoked_at)
    ON TABLE admin_tokens TO disblock_token_admin;
  GRANT INSERT (id, user_id, label, token_hash) ON TABLE admin_tokens TO disblock_token_admin;
  GRANT UPDATE (revoked_at) ON TABLE admin_tokens TO disblock_token_admin;
  GRANT DELETE ON TABLE admin_tokens TO disblock_token_admin;
  ALTER ROLE disblock_token_admin SET statement_timeout = '10s';
  ALTER ROLE disblock_token_admin SET idle_in_transaction_session_timeout = '30s';
  ```

  Store the resulting connection string in `admin/.env.local` (never committed),
  e.g. `ADMIN_TOKEN_DATABASE_URL_STAGING=…`, then provision or revoke tokens
  without restarting Fly machines:

  ```bash
  pnpm admin-token staging add --discord-id '<Discord user ID>' --label 'laptop'
  pnpm admin-token staging list
  pnpm admin-token staging revoke '<token UUID>'
  pnpm admin-token staging delete --discord-id '<Discord user ID>'
  ```

- **Opening the admin UI**: save the printed personal token in `admin/.env.local`
  (`ADMIN_TOKEN_LOCAL=…`, `ADMIN_TOKEN_STAGING=…`, `ADMIN_TOKEN_PRODUCTION=…`),
  then run one command:

  ```bash
  node scripts/admin.mjs staging      # or `production`, or omit for local dev
  ```

  This wakes the staging machine and keeps it up while the admin app is open,
  opens `fly proxy 8081:8081 -a disblock-api-staging`, launches the local
  Vite server (`127.0.0.1:5174`), injects `Authorization: Bearer <token>` on
  proxied `/admin/*` requests (never exposed to the browser), and closes the
  tunnel when you quit.
- **Waiting list**: an account signing up while Free sign-ups are closed, the
  cap on active Free bots is reached, or others are already waiting is
  created with `admitted_at` unset. It can build and simulate bots, which do
  not run (interactions get a "paused" notice). Every hour, and as soon as an
  admin changes the settings, while sign-ups are open, the oldest waiting
  accounts whose Free bots fit under the cap are let in and their enabled bots
  start. "Let in" on the admin page admits the
  next accounts whatever the cap. A bot with a paid plan always runs, and its
  first active subscription admits its owner.
- **Active Free bots** count enabled, unsuspended bots without an active
  subscription, owned by admitted accounts. Lowering the cap below the current
  count stops admissions; it does not stop running bots.
- **Per-minute limit**: each bot counts its runs in one-minute windows, in the
  API process (fly.toml keeps one machine). Past the limit of its plan (Free or
  paid setting), runs are refused until the next minute: the activity log
  records them and interactions answer "too many requests". A bot over its
  limit for the configured number of minutes in a row is suspended
  (`suspension_reason = 'rate_limit'`) and stopped; its owner sees why on the
  bot's dashboard and resumes it once the loop is fixed.
- **Emergency stop**: the admin page lists the busiest bots of the last hour
  and the suspended ones. "Suspend" stops a bot at once with an optional note
  for its owner (`suspension_reason = 'admin'`); only an admin resumes it.
  Both actions are recorded in `admin_audit`:

  ```sql
  SELECT a.created_at, u.username AS admin, a.action, a.target, a.detail
  FROM admin_audit a LEFT JOIN users u ON u.id = a.admin_id
  ORDER BY a.created_at DESC LIMIT 50;
  ```

## Slack alerts

`alerts/` is a Cloudflare Worker that checks production every five minutes and
posts what changed to `#disblock-alerts` in the nvbes Slack workspace. It
exists because Fly's managed Grafana runs with alerting turned off, Neon only
exports metrics on the Scale plan, and Sentry only posts to Slack on the Team
plan. It runs outside Fly, so it still reports when Fly is down, and it has no
public address.

| Check | Reports |
| --- | --- |
| Fly | No machine or more than one, a crash, out of memory, memory from 80%, saturated CPU, 5xx responses, slow responses. |
| Sentry | New and regressed production issues, 100 errors in an hour, 80% of the monthly error quota. |
| Neon | No usable production compute, failed operations, 5 GB stored, 200 compute hours in the period. |
| Postgres | 80% of the connections used, blocked queries, a transaction open for five minutes, transaction ID wraparound. |
| Stripe | Billing webhook disabled or not delivered, disputes, fraud warnings, failed payouts, renewals and delayed payments. |

The site and the API are left to Better Stack, which posts its incidents to the
same channel through its own Slack integration. It also watches the Worker: each
successful run calls a Better Stack heartbeat, whose silence is an incident.

An alert is posted once, repeated every six hours while it is critical, and
closed by a "Résolu" message. A check that fails three times in a row says so.
The Postgres query runs at most once an hour and only while the compute is
already awake, so that it never keeps the database from sleeping.

Its secrets are set with `pnpm exec wrangler secret put <name>` in `alerts/`:

| Secret | Access |
| --- | --- |
| `SLACK_WEBHOOK_URL` | Incoming webhook of `#disblock-alerts`. |
| `FLY_API_TOKEN` | `fly tokens create readonly --org <slug>`; a deploy token cannot read metrics. |
| `NEON_API_KEY` | API key limited to the project. |
| `SENTRY_AUTH_TOKEN` | Internal integration that reads projects, issues and the organization. |
| `MONITOR_DATABASE_URL` | Production, as a role that only holds `pg_monitor`. Without it the Postgres check is off. |
| `STRIPE_RESTRICTED_KEY` | Live restricted key (`rk_…`) that reads events, webhook endpoints and the objects of the announced events. A secret key is refused. Without it the Stripe check is off. |
| `HEARTBEAT_URL` | Better Stack heartbeat, expected every 5 minutes with 10 of grace. |

`pnpm dry-run` runs the checks with the tokens of `.env` and prints the
message without sending it. `pnpm run deploy` publishes the Worker: the deploy
workflow does not.

## Error tracking

The API initializes Sentry only when `SENTRY_DSN` is set. Errors logged at the
`ERROR` level become issues; INFO-and-higher tracing spans are sampled at 10%
by default. `SENTRY_TRACES_SAMPLE_RATE` accepts a value from `0` to `1`, and
`RELEASE_VERSION` is baked into the deploy image from the Git revision.

Set the following Fly secrets for each environment:

```bash
fly secrets set SENTRY_DSN='https://public-key@o0.ingest.sentry.io/project' \
  SENTRY_TRACES_SAMPLE_RATE=0.1 --app disblock-api-staging
```

Create two Sentry issue alerts: one for a new production issue and one for a
regression. Route both to the same on-call destination as
`OPS_ALERT_WEBHOOK_URL`. The instrumentation deliberately excludes DEBUG
spans and does not send structured application logs, reducing the risk that
user-supplied Discord content reaches Sentry.

## Backups and restore drills

The daily job dumps production in PostgreSQL's custom format, encrypts the dump
client-side with `age`, and stores only the encrypted object and its SHA-256
checksum in the private R2 bucket `disblock-backups`. The first successful
backup of each month is also stored under `monthly/`.

| Prefix | Locked for | Deleted after |
| --- | --- | --- |
| `daily/` | 35 days | 36 days |
| `monthly/` | 366 days | 367 days |

The bucket's lock rules refuse to overwrite or delete an object before that
time, whatever the key used; its lifecycle rules then delete it. A Cloudflare
account administrator can still remove a lock rule. Neon itself only keeps six
hours of history.

| Name | Kind | Meaning |
| --- | --- | --- |
| `BACKUP_DATABASE_URL` | Repository secret | Direct (not pooled) Neon production connection string of the role `disblock_backup`. |
| `BACKUP_AGE_RECIPIENT` | Repository secret | Public `age1…` encryption recipient. |
| `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY` | Repository secrets | R2 API token, **Object Read & Write** on `disblock-backups` only. |
| `CLOUDFLARE_ACCOUNT_ID` | Repository variable | Account that holds the bucket. |
| `BACKUP_AGE_IDENTITY` | `restore-drill` secret | Private age identity (`AGE-SECRET-KEY-…`), nowhere else in GitHub. |
| `BACKUP_R2_READ_ACCESS_KEY_ID`, `BACKUP_R2_READ_SECRET_ACCESS_KEY` | `restore-drill` secrets | R2 API token, **Object Read only** on `disblock-backups` only. |
| `BACKUP_RESTORE_DATABASE_URL` | `restore-drill` secret | Direct connection string of the database `restore_drill`, on the Neon branch `restore-drill`. |

Keep the age identity in a password manager too: GitHub never shows a secret
again, and no backup can be read without it.

`disblock_backup` can only read. It is created once on the production branch,
with a password of its own:

```sql
CREATE ROLE disblock_backup LOGIN PASSWORD '…';
GRANT CONNECT ON DATABASE neondb TO disblock_backup;
GRANT pg_read_all_data TO disblock_backup;
```

`neondb` lets no role connect by default, hence the first grant.

`pg_dump` refuses a server newer than itself: after a major upgrade of the Neon
project, change `POSTGRES_VERSION` in both workflows.

Both workflows install the same official release of `age`, pinned by its
checksum: the one in Ubuntu cannot read post-quantum keys (`age1pq1…`).

Run **Database restore drill** monthly and approve its protected environment. It
restores the newest daily backup, or the object given as `backup_key` (for
example `monthly/disblock-….dump.age`): it checks the checksum, decrypts the
dump, restores it, requires every table of the dump and at least one user, and
reports the users and bots counts in the run summary. It erases its target
before and after, and refuses any database not named `restore_drill`.

To recover production, restore the same way into a new Neon branch, check it,
then point the API at it. Never restore over the damaged database.

## Incident response

1. A failed deployment, probe or backup sends a link to the exact GitHub run.
   A production deployment remains protected by the GitHub Environment gate.
2. For an API outage, check the Fly health check and Sentry issue/trace, then
   [roll back](#roll-back) to the last good commit.
3. For data loss, first create a Neon branch from the relevant restore point.
   Use the restore drill workflow on that branch; do not restore directly over
   production. Validate row counts and application health before any cutover.

## Admin monitoring, marketing & user dossiers (6PN)

The private admin UI served on `ADMIN_PORT` (`127.0.0.1` locally, `fly-local-6pn` on
Fly) exposes five sections:

- **Overview**: Free capacity guardrails, per-plan counts, waitlist batch admission,
  busiest/suspended bots, high-level KPIs, and provider health badges.
- **Monitoring & Providers**: Internal server/PostgreSQL/Discord Gateway telemetry,
  24h latency percentiles and error breakdown, plus live concurrent aggregation across
  8 external services cached for 60s in `provider_snapshots`:
  Fly (`FLY_API_TOKEN`, `FLY_APP`, `FLY_ORG_SLUG`),
  Neon (`NEON_API_KEY`, `NEON_PROJECT_ID`, `NEON_ORG_ID`),
  Cloudflare (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_WORKER_NAME`),
  Sentry (`SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_SERVER_PROJECT`, `SENTRY_WEB_PROJECT`, `SENTRY_BASE_URL`),
  GitHub Actions (`GITHUB_TOKEN`, `GITHUB_REPO`),
  Stripe (`STRIPE_SECRET_KEY`),
  PostHog (`POSTHOG_PROJECT_API_KEY`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`, `POSTHOG_HOST`, `POSTHOG_APP_HOST`),
  and Discord Status.
- **Marketing & Growth**: PostHog EU product analytics via HogQL, conversion funnel,
  UTM & template attribution, campaign/promo code management, referral program
  review (`STRIPE_REFERRAL_COUPON_ID`), and unit-economics Free capacity simulator.
- **Users & Dossiers ("Relevé")**: Searchable/filterable user directory, CSV
  directory export, per-user JSON/CSV dossier export, internal notes, waitlist
  admission, account ban/unban, and audited credit adjustments. **Change plan**
  on a bot sets its plan without a payment, up or down, until an admin removes
  it (`bot_plan_overrides`). It takes precedence over the bot's Stripe
  subscription, which stays active and billed. Limits read the `bot_plans`
  view; revenue and paying accounts only count `bot_subscriptions`.
- **Audit Log**: Searchable global `admin_audit` history.

For the web client (`web`), set `POSTHOG_PROJECT_API_KEY` (and optionally
`POSTHOG_HOST`, defaulting to `https://eu.i.posthog.com`) in the GitHub
environment variables so the deploy workflow passes `VITE_POSTHOG_KEY` during the
Cloudflare Worker build. Keep admin tokens provisioned only via the restricted
`ADMIN_TOKEN_DATABASE_URL` role and the private 6PN WireGuard tunnel (`node scripts/admin.mjs`).
