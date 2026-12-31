# API access

How applications and scripts reach an account's bots. The code is in
`crates/server/src/access.rs`, `oauth/`, `personal_tokens.rs`, `public_api/`,
`mcp/` and `outgoing_webhooks/`, the `disblock` command in `crates/cli`, and the plugin for assistants in
`plugins/disblock`.

## Tokens

| Token | Prefix | Lifetime |
| --- | --- | --- |
| Personal token, created in **Account → API and applications** | `disblock_pat_` | 1 to 365 days, or none |
| OAuth access token | `disblock_at_` | 1 hour |
| OAuth refresh token | `disblock_rt_` | 60 days, replaced at each use |

Postgres only holds their SHA-256 hashes. They are sent as
`Authorization: Bearer …` and open `/api/v1/*` and `/mcp` only. The session
cookie opens neither, and these tokens open no other route.

An OAuth access token opens the one of the two it was requested for; a personal
token opens both.

## Permissions

| Scope | Allows |
| --- | --- |
| `bots:read` | Read bots, their programs, versions and settings |
| `logs:read` | Read execution history, errors and usage |
| `programs:write` | Save new versions, without putting them online |
| `webhooks:manage` | Create, change and delete outgoing webhooks |
| `deploy:test` | Put a version online in the test environment |
| `deploy:production` | Put a version online in production |

A token covers every bot of the account or only the chosen ones. No scope gives
access to Discord tokens, secret values, billing or account deletion.

## Routes

| Route | Scope |
| --- | --- |
| `GET /api/v1/me` | any |
| `GET /api/v1/bots` | `bots:read` |
| `GET /api/v1/bots/{id}`: plan, environments and the version online in each | `bots:read` |
| `GET /api/v1/bots/{id}/program?environment=production`: the program online | `bots:read` |
| `GET /api/v1/bots/{id}/versions`: as many as the bot's plan keeps | `bots:read` |
| `GET /api/v1/bots/{id}/versions/{version}`: one version and its program | `bots:read` |
| `POST /api/v1/bots/{id}/validate`: check a program, save nothing | `bots:read` |
| `POST /api/v1/bots/{id}/versions`: save a version, put nothing online | `programs:write` |
| `POST /api/v1/bots/{id}/environments/{environment}/deployments`: put a version online | `deploy:test` or `deploy:production` |
| `GET /api/v1/bots/{id}/logs?environment=&success=&limit=&before=` | `logs:read` |
| `GET /api/v1/bots/{id}/stats?environment=&days=14`: 1 to 30 days | `logs:read` |
| `/api/v1/bots/{id}/webhooks…`: see [Outgoing webhooks](#outgoing-webhooks) | `webhooks:manage` |

`v1` may gain routes and fields; none is renamed or removed.

**Errors** are JSON objects with `error`, a sentence, and `code`, a stable name:
`bad_request`, `not_found`, `not_deployed`… A bot the token does not reach is
`not_found`, like one that does not exist.

**Logs** come latest first, at most 100 at once. `next` is what to send as
`before` for older runs; it is `null` on the last page.

**Validation** answers `200` with `{"valid": false, "errors": […]}` when the
program is refused. The body is `{"program_version": 2, "program": {…}}`, which
is also what the version routes return, so what is read can be sent back. The
check is the one that saving runs, and stops at the first error:

| `code` | Meaning |
| --- | --- |
| `invalid_format` | The JSON is not a program |
| `invalid_program` | The program breaks a rule of Disblock or Discord |
| `plan_required` | The bot needs the plan named in `plan` |

`location` says where, with positions counted from 0.

**Saving** takes the same body plus `base_version`, the latest version the
program was made from: `0` for a bot without versions. It answers `201` with the
new version. A refused program answers `422`, or `402` for `plan_required`, with
the fields above. When the bot has a later version, the answer is `409
version_conflict` with its number in `version`, and nothing is saved: read that
version and make the change again from it.

**Deploying** takes `{"version": 12}` and answers with the environment. The
commands are registered on Discord first; if Discord refuses, what was online
stays. An older version is deployed the same way, which is how to go back.

A version saved here has a program but no blocks. The editor makes them when it
opens the bot (`web/src/blocks/fromProgram.ts`), says that the version came from
the API, and names what no block can show. The blocks of the version before it
are kept for the parts that did not change. While the version is not online, the
editor shows it as not live yet, and saving there puts it online. A save in the
editor is refused in the same way when a later version exists, and offers to
open it or to replace it.

**Limits** apply to the account, whatever the number of tokens, and follow the
best plan among its bots: 60 requests a minute in Free and Nano, 90 in
Starter, 120 in Pro, 300 in Ultra and 600 in Max. Past that the answer is `429` with `Retry-After`. The numbers
are in `crates/core/src/plans.rs` and `plan-grid.json`.

## Command line

`cargo install --path crates/cli` installs `disblock`.

| Command | Does |
| --- | --- |
| `disblock login` | Sign in through the browser; `--with-token` reads a personal token from the standard input |
| `disblock logout`, `whoami` | End the sign-in, show the account in use |
| `disblock bots`, `status <bot>`, `versions <bot>` | List bots, show one, list its versions |
| `disblock pull <bot> [--env test \| --version 12] [-o bot.json]` | Read a program |
| `disblock validate <bot> bot.json` | Check a program; the exit code is 1 when it is refused |
| `disblock push <bot> bot.json [--base 12]` | Save a program as a new version, without putting it online |
| `disblock deploy <bot> <version> [--env production]` | Put a version online, in test unless told otherwise |
| `disblock promote <bot>` | Put the version online in test online in production |
| `disblock logs <bot> [--failed] [--follow]` | Show runs, oldest first |
| `disblock stats <bot> [--days 7]` | Count runs and failures |
| `disblock webhooks list <bot>` | List the outgoing webhooks |
| `disblock webhooks create <bot> <address> --events deployment.failed,runs.failed` | Add one, and print its secret once |
| `disblock webhooks update <bot> <webhook> [--address …] [--events …] [--on \| --off]` | Change one |
| `disblock webhooks delete`, `renew-secret`, `test`, `deliveries` `<bot> <webhook>` | Remove one, replace its secret, try it, show what was sent |
| `disblock webhooks replay <bot> <webhook> <delivery>` | Send a delivery again |

`<bot>` is an ID or a name. A sign-in made before `disblock webhooks` existed does
not cover it: run `disblock login` again. `--json` prints the API's answers, one run per line
for `logs`. `--url` or `DISBLOCK_URL` names another server, which must use HTTPS
unless it is on this computer.

`pull` writes the version's number in the file. `push` sends it as the base, then
writes the new number, so that the next push starts from it. It is refused when
someone saved a version since. `--base` gives the number for a file without one.

In CI, set `DISBLOCK_TOKEN` to a personal token limited to `bots:read` and the
bot to check; nothing is written to the disk. Otherwise the tokens are in
`~/.config/disblock/credentials.json` (`%APPDATA%\disblock` on Windows),
readable by its owner only. `DISBLOCK_CONFIG_DIR` changes the folder.

The command is an OAuth client the server knows as `disblock-cli`. The consent
page shows Disblock's own host for it, and its answers only go to a port of the
user's computer.

## MCP server

Assistants connect to `{PUBLIC_URL}/mcp`, `https://disblock.org/mcp` in
production. The server (`crates/server/src/mcp.rs`) gives the public API as
tools, with the same permissions and the same request limits.

| Tool | Scope |
| --- | --- |
| `list_bots`, `get_bot`, `list_versions` | `bots:read` |
| `get_program`: the program online, or a saved version | `bots:read` |
| `validate_program`: check a program, save nothing | `bots:read` |
| `describe_program_format`: what a program may contain, then the exact schema of the names asked for | any |
| `get_logs`, `get_stats` | `logs:read` |
| `list_webhooks`, `list_webhook_deliveries` | `webhooks:manage` |
| `replay_webhook_delivery`: send a delivery again | `webhooks:manage` |
| `save_version`: save a program made from `base_version`, put nothing online | `programs:write` |
| `deploy_to_test` | `deploy:test` |
| `deploy_to_production` | `deploy:production` |

`bot` is an ID or a name. A tool that fails answers with the API's sentence and
`code`, which the assistant reads. The tools that only read are declared so, and
`deploy_to_production` is declared destructive: assistants ask before calling it.
No tool creates a webhook or renews its secret, because the secret would end up
in the conversation. The consent page ticks everything an assistant asks for except "Deploy to
production".

The format comes from `crates/program` (`json_schema` and `PLACEHOLDERS`), so a
new block is described as soon as it exists; its doc comment is its description.

The server keeps no session: it speaks the 2026-07-28 version of the protocol
and the older ones. Without a token it answers `401` with the address of
`/.well-known/oauth-protected-resource/mcp` and the scopes to ask for.

### Connecting an assistant

**Account → API and applications** shows these. The first two install the plugin,
which holds the server's address and the skills:

```bash
claude plugin marketplace add shaynlink/disblock && claude plugin install disblock@disblock
```

```bash
codex plugin marketplace add shaynlink/disblock && codex plugin add disblock@disblock && codex mcp login disblock
```

In Claude Code, `/mcp` then opens the sign-in. ChatGPT and others take the
address of the server alone. An assistant that cannot sign in through the browser
sends a personal token in the `Authorization` header.

| Skill | For |
| --- | --- |
| `fix-bot` | Find why a bot fails or stays silent, from its runs and its program, and repair it |
| `change-bot` | Make a change, check it, save it and try it in the test environment |
| `check-program-in-ci` | Keep a program in a repository, check it and deploy it with the `disblock` command |

Both installers read the repository's default branch. After changing the plugin,
raise `version` in its two manifests, `.claude-plugin/plugin.json` and
`.codex-plugin/plugin.json`, and run `claude plugin validate plugins/disblock`.

## In the browser (WebMCP)

Pages offer tools to the assistant built into the user's browser, through
[WebMCP](https://webmachinelearning.github.io/webmcp/). The public pages have
two, which only read: `search_disblock` searches the site and
`read_disblock_page` reads one of its pages (`web/src/webmcp/siteTools.ts`).

The blocks editor has those below. They act on the open tab with the user's
session: there is no token and no consent page.

| Tool | What it does |
| --- | --- |
| `read_bot_editor` | The bot, its triggers with their index, its subflows, the problems found, whether changes are unsaved |
| `read_program` | The program the blocks make now, or some of its handlers |
| `describe_program_format` | The same answer as the MCP server's tool |
| `change_program` | Add, replace or remove handlers and subflows, all or none |
| `simulate_handler` | Run a trigger in the simulator, without Discord |
| `show_handler` | Select a trigger and bring it into view |

`change_program` first has the server check the program as saving it would
(`POST /api/bots/{id}/program/check`, which saves nothing). It then opens the
result as blocks, in one step of the undo history, under a notice that names
what changed. It changes nothing when the program is refused, when a block could
not show all of it, or when the user edited the blocks in the meantime. **No
tool saves, deploys, or reads a token or a secret**: the user reviews the blocks
and clicks Save. What people wrote, such as the texts of a bot, is declared
untrusted, so that an assistant does not take it for instructions.

The proposal still changes, so `web/src/webmcp/pageTools.ts` registers the tools
on `window.toolManager`, as the draft says since December 2026, or else on
`document.modelContext`, as Chrome does. Other browsers get nothing, and do not
download the tools.

In Chrome, WebMCP is an origin trial:

- To try it on your computer, turn on `chrome://flags/#enable-webmcp-testing`.
- To give it to visitors, register the site for the WebMCP trial on
  [Chrome's origin trials page](https://developer.chrome.com/origintrials), and
  save the token as the `WEBMCP_TRIAL_TOKEN` variable of the GitHub environment.
  The build reads it as `VITE_WEBMCP_TRIAL_TOKEN`. A token is public, is tied to
  one origin and expires: renew it before its end date.

## Outgoing webhooks

A bot tells addresses of its owner what happens to it: 1 in Free and Nano, 2 in
Starter, 3 in Pro, 10 in Ultra, 25 in Max. They are managed in **Settings → Outgoing webhooks**, through
the API or with `disblock webhooks`. The code is in
`crates/server/src/outgoing_webhooks/`.

| Route, under `/api/v1/bots/{id}/webhooks` | Does |
| --- | --- |
| `GET`, `POST` | List, create with `{"url", "events"}` |
| `PATCH /{webhook}`, `DELETE /{webhook}` | Change `url`, `events` or `enabled`; delete |
| `POST /{webhook}/secret` | Replace the signing secret; the former one stops at once |
| `POST /{webhook}/test` | Send a `webhook.test` event |
| `GET /{webhook}/deliveries` | The last 50 deliveries |
| `POST /{webhook}/deliveries/{delivery}/replay` | Send a delivery again |

The address uses HTTPS and a public host. Creating a webhook and renewing its
secret are the only answers that hold `secret`. Sending `runs.failed` somewhere
also needs `logs:read`, since it carries errors of the runs. A bot that leaves
a better plan keeps its webhooks, but only the oldest ones that are on, as many as
the new plan has, receive anything; `over_limit` marks the others.

### Events

The body is `{"type", "timestamp", "data"}`. `data.bot` holds the bot's `id` and
`name`, and the rest depends on the event:

| `type` | When | `data` |
| --- | --- | --- |
| `deployment.succeeded` | A version went online | `environment`, `version` |
| `deployment.failed` | A version could not go online | `environment`, `version`, `reason` |
| `runs.failed` | Runs failed | `since`, `until`, `total`, `failures` |
| `token.rejected` | Discord began refusing the token | `environment` |
| `quota.reached` | The month's DCU and the credits, or the bot's monthly credit cap, are used up; again only if credits bought since run out too | `monthly_runs`, the DCU of the month |
| `bot.suspended` | Disblock stopped the bot | `reason` (`rate_limit` or `admin`), `note` |

`runs.failed` tells the first failure within seconds, then gathers the next ones:
one event every 5 minutes at most. `failures` groups them by `environment`, `trigger` and `error`, with `count` and `last_at`, at most
20 groups; `total` counts every failure.

### Checking the signature

Requests follow [Standard Webhooks](https://www.standardwebhooks.com), whose
libraries check them in most languages.

| Header | Holds |
| --- | --- |
| `webhook-id` | The delivery's ID, the same at each attempt |
| `webhook-timestamp` | When this attempt was sent, in Unix seconds |
| `webhook-signature` | `v1,` then the Base64 HMAC-SHA256 of `{id}.{timestamp}.{body}` |

The key is what follows `whsec_` in the secret, decoded from Base64. Sign the
body as received, before parsing it; compare in constant time; and refuse a
timestamp more than 5 minutes away. An event can arrive twice: remember
`webhook-id`. A replay keeps it.

### Retries

Any `2xx` answer within 10 seconds is a success. Redirects are not followed.
Otherwise the delivery is tried again after 1 minute, 5 minutes, 30 minutes,
2 hours, 8 hours and 24 hours, then fails. Events of one webhook leave one at a
time, and one being retried does not hold back the next ones, so order is not
guaranteed: use `timestamp`.

Disblock turns a webhook off when a delivery used all its attempts and nothing
got through for 3 days, or at once when the address answers `410 Gone`. Its
waiting deliveries fail. `gave_up_at` says when; setting `enabled` to `true`
starts it again. Deliveries are kept for 30 days.

## Connecting an application

`https://disblock.org/auth.md` tells this to assistants (`authMd` in
`web/src/seo/agents.ts`): keep both in step.

An application starts from `/api/v1/me` without a token: the `401` names
`/.well-known/oauth-protected-resource/api/v1`, which names the authorization
server, whose addresses are in `/.well-known/oauth-authorization-server`.

1. **Identify.** The `client_id` is the HTTPS URL of the application's metadata
   document, whose host the consent page shows, or the one received from
   `POST /api/oauth/register`, which the consent page marks as not verified.
   Every client is public: there is no client secret.
2. **Ask.** Send the user to `/oauth/authorize` with `response_type=code`,
   `code_challenge_method=S256`, and optionally `scope`, `state` and
   `resource`: `{PUBLIC_URL}/api/v1`, the default, or `{PUBLIC_URL}/mcp`.
   `{PUBLIC_URL}` alone also names the API, for clients that start from
   `/.well-known/oauth-protected-resource`.
   Without `scope`, the request is for `bots:read logs:read`.
3. **Exchange.** The code lasts 60 seconds and works once at
   `POST /api/oauth/token`. The answer's `scope` is what the user left ticked.
4. **Renew** with `grant_type=refresh_token`, keeping the new refresh token.
5. **Disconnect** with `POST /api/oauth/revoke`.

A code used twice, or a refresh token used again more than 30 seconds after its
replacement, revokes everything the application received: one of the two holders
is not the application. The server then logs
`refresh token used again, grant revoked`.

The server's hourly cleanup removes expired codes and tokens, grants without a
usable token, and clients nobody uses.
