# API access

How applications and scripts reach an account's bots. The code is in
`crates/server/src/access.rs`, `oauth/`, `personal_tokens.rs` and
`public_api.rs`.

## Tokens

| Token | Prefix | Lifetime |
| --- | --- | --- |
| Personal token, created in **Account → API and applications** | `disblock_pat_` | 1 to 365 days, or none |
| OAuth access token | `disblock_at_` | 1 hour |
| OAuth refresh token | `disblock_rt_` | 60 days, replaced at each use |

Postgres only holds their SHA-256 hashes. They are sent as
`Authorization: Bearer …` and open `/api/v1/*` only. The session cookie does
not open `/api/v1/*`, and these tokens open no other route.

## Permissions

| Scope | Allows |
| --- | --- |
| `bots:read` | Read bots, their programs, versions and settings |
| `logs:read` | Read execution history, errors and usage |
| `programs:write` | Save new versions, without putting them online |
| `webhooks:manage` | Create, change and delete webhooks |
| `deploy:test` | Put a version online in the test environment |
| `deploy:production` | Put a version online in production |

A token covers every bot of the account or only the chosen ones. No scope gives
access to Discord tokens, secret values, billing or account deletion.

## Routes

| Route | Scope |
| --- | --- |
| `GET /api/v1/me` | any |
| `GET /api/v1/bots` | `bots:read` |

The other scopes can be granted already, but no route uses them yet. An account
can make 120 requests a minute, whatever the number of tokens; past that the
answer is `429` with `Retry-After`.

## Connecting an application

An application starts from `/api/v1/me` without a token: the `401` names
`/.well-known/oauth-protected-resource/api/v1`, which names the authorization
server, whose addresses are in `/.well-known/oauth-authorization-server`.

1. **Identify.** The `client_id` is the HTTPS URL of the application's metadata
   document, whose host the consent page shows, or the one received from
   `POST /api/oauth/register`, which the consent page marks as not verified.
   Every client is public: there is no client secret.
2. **Ask.** Send the user to `/oauth/authorize` with `response_type=code`,
   `code_challenge_method=S256`, and optionally `scope`, `state` and
   `resource={PUBLIC_URL}/api/v1`. Without `scope`, the request is for
   `bots:read logs:read`.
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
