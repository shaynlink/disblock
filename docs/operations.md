# Operations runbook

This repository has four operational workflows. They are intentionally
configuration-only until the required GitHub environments, credentials and
external accounts are configured; no production service is touched by merging
these files.

| Capability | Implementation | Trigger |
| --- | --- | --- |
| Verification | `.github/workflows/ci.yml` | Pull requests and `main` |
| Staging and promotion | `.github/workflows/deploy.yml` | Successful `main` CI; manual production promotion |
| Availability alerts | `.github/workflows/health.yml` | Every 15 minutes |
| Backup and restoration | `.github/workflows/database-backup.yml`, `restore-drill.yml` | Daily 03:17 UTC; manual restore drill |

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

At repository scope, set `STAGING_HEALTH_URL` and `PRODUCTION_HEALTH_URL` for
the scheduled probes. They should be the direct Fly origins so an unhealthy
worker cannot mask a failed API.

## Billing

Stripe products, prices and webhook events are listed in the README ("Stripe
Billing"); staging uses test-mode prices with the same amounts.

- **Tier changes**: a bot that already has a plan changes tier in the Customer
  Portal. In Stripe, Settings → Billing → Customer portal: turn on "Customers
  can switch plans", add the Pro, Ultra and Max products with their monthly and
  yearly prices, and prorate. The webhook reads the new tier from the
  subscription's price, so the bot changes plan with the next
  `customer.subscription.updated`.
- **Credits**: a top-up is credited by `checkout.session.completed` once it is
  paid (or by `checkout.session.async_payment_succeeded` for delayed methods),
  once per Checkout Session. Credits are spent automatically, 1,000 executions
  for €0.50, when a bot passes its monthly executions. Every change is in
  `credit_ledger`; this query must return no row:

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
  1. a Free bot subscribes to Pro from its Billing page: the page shows Pro and
     the bot can save a gateway trigger;
  2. the portal switches it to Ultra: after `customer.subscription.updated`
     the page shows Ultra;
  3. a €5 top-up from Account → Billing shows a €5.00 balance, once even if
     `stripe events resend` delivers the event again;
  4. canceling in the portal shows the end-of-period notice; after
     `customer.subscription.deleted` the bot is back on Free;
  5. the ledger query above returns no row.

## Public site build

`vp build` prerenders every public page (landing, pricing, templates,
comparison, docs, legal; English and French) from `dist/index.html`, then
writes `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt` and one Open
Graph image per page under `dist/og/`. The images are rendered by
`@takumi-rs/core` (a native module, installed with the dev dependencies) with
the bundled woff2 fonts; the build needs no network. Absolute URLs use
`VITE_SITE_URL`, which defaults to `https://disblock.org`: set it for a
staging build so canonical links and the sitemap point at staging.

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

The help center and the public footer link to the community Discord server
and the status page when `VITE_SUPPORT_DISCORD_URL` and `VITE_STATUS_PAGE_URL`
are set at build time (https URLs only; anything else is ignored). Without
them the help center points readers at the contact e-mail instead.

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

## Cost guards

The Free plan's capacity is set from the admin page (`/admin`), without a
deploy; changes apply within a minute and are recorded in `admin_audit`.
Defaults and their meaning are in docs/v1-blueprint.md, section 3.

- **Admins**: granted with SQL only, never from the app. In Neon's SQL
  editor (or `psql` with `DATABASE_URL`), run
  `UPDATE users SET is_admin = true WHERE discord_id = '<Discord user ID>';`
  (set it back to `false` to revoke). The account must have signed in once.
- **Waiting list**: an account signing up while Free sign-ups are closed, the
  cap on active Free bots is reached, or others are already waiting is
  created with `admitted_at` unset. It can build and simulate bots, which do
  not run (interactions get a "paused" notice). Every minute, while sign-ups
  are open, the oldest waiting accounts whose Free bots fit under the cap are
  let in and their enabled bots start. "Let in" on the admin page admits the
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

The daily job creates a PostgreSQL custom-format dump, encrypts it client-side
with `age`, and stores only the encrypted object plus its SHA-256 checksum in
S3 with SSE-KMS. Set these repository values:

| Name | Kind | Meaning |
| --- | --- | --- |
| `BACKUP_DATABASE_URL` | Secret | Direct Neon production connection string, backup role only. |
| `BACKUP_AGE_RECIPIENT` | Secret | Public `age1…` encryption recipient. |
| `BACKUP_S3_URI` | Variable | `s3://bucket/prefix`, in a dedicated backup account/prefix. |
| `BACKUP_KMS_KEY_ID` | Secret | KMS key ARN or ID used for object encryption. |
| `AWS_REGION` | Variable | Region of the backup bucket. |
| `AWS_BACKUP_ROLE_ARN` | Secret | GitHub OIDC role with only the required prefix permissions. |
| `BACKUP_AGE_IDENTITY` | Secret | Private age identity, available **only** to `restore-drill`. |
| `BACKUP_RESTORE_DATABASE_URL` | Secret | Isolated Neon restore-drill branch; never staging or production. |

Configure S3 versioning, Object Lock (or an immutable retention policy), and a
lifecycle rule that retains daily backups for at least 35 days and monthly
backups for at least 12 months. The IAM role needs `PutObject` for the backup
workflow and `GetObject` only for the `restore-drill` environment.

Run a restore drill monthly: select a recent encrypted `s3://…/*.dump.age`
object in **Database restore drill**, approve the protected environment, then
review the users/bots counts from the job log. The workflow runs `pg_restore
--clean` against the isolated target, so its target must be disposable.

## Incident response

1. A failed deployment, probe or backup sends a link to the exact GitHub run.
   A production deployment remains protected by the GitHub Environment gate.
2. For an API outage, check the Fly health check and Sentry issue/trace, then
   roll back with `fly releases rollback --app disblock-api`.
3. For data loss, first create a Neon branch from the relevant restore point.
   Use the restore drill workflow on that branch; do not restore directly over
   production. Validate row counts and application health before any cutover.
