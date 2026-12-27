-- Access to the public API: tokens an account creates for its own scripts, and
-- the applications it authorizes through OAuth 2.1. Only SHA-256 hashes of
-- tokens and codes are stored, never their values.

-- `bot_ids` limits a token or a grant to these bots; NULL covers every bot of
-- the account, the future ones included. The ID of a deleted bot is never
-- given to another one, so it may stay in the list.
CREATE TABLE personal_access_tokens (
    id           UUID PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    token_hash   BYTEA NOT NULL UNIQUE,
    -- The token's last characters, to recognize it in the list.
    hint         TEXT NOT NULL,
    scopes       TEXT[] NOT NULL CHECK (cardinality(scopes) > 0),
    bot_ids      UUID[] CHECK (cardinality(bot_ids) > 0),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ
);
CREATE INDEX personal_access_tokens_user_id_idx ON personal_access_tokens (user_id);

-- Applications, all public clients: PKCE protects their codes.
CREATE TABLE oauth_clients (
    -- An HTTPS URL for a client described by its metadata document, or an
    -- identifier given at registration.
    id                  TEXT PRIMARY KEY,
    name                TEXT NOT NULL,
    redirect_uris       TEXT[] NOT NULL CHECK (cardinality(redirect_uris) > 0),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- When the metadata document was last read; NULL for a registered client.
    metadata_fetched_at TIMESTAMPTZ,
    last_used_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One approval of an application by an account. Deleting it revokes
-- every code and token issued from it.
CREATE TABLE oauth_grants (
    id           UUID PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    client_id    TEXT NOT NULL REFERENCES oauth_clients (id) ON DELETE CASCADE,
    scopes       TEXT[] NOT NULL CHECK (cardinality(scopes) > 0),
    bot_ids      UUID[] CHECK (cardinality(bot_ids) > 0),
    -- The API its tokens are for (RFC 8707).
    resource     TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ
);
CREATE INDEX oauth_grants_user_id_idx ON oauth_grants (user_id);
CREATE INDEX oauth_grants_client_id_idx ON oauth_grants (client_id);

CREATE TABLE oauth_codes (
    code_hash      BYTEA PRIMARY KEY,
    grant_id       UUID NOT NULL REFERENCES oauth_grants (id) ON DELETE CASCADE,
    redirect_uri   TEXT NOT NULL,
    code_challenge TEXT NOT NULL,
    expires_at     TIMESTAMPTZ NOT NULL,
    used_at        TIMESTAMPTZ
);
CREATE INDEX oauth_codes_grant_id_idx ON oauth_codes (grant_id);

CREATE TABLE oauth_access_tokens (
    token_hash BYTEA PRIMARY KEY,
    grant_id   UUID NOT NULL REFERENCES oauth_grants (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX oauth_access_tokens_grant_id_idx ON oauth_access_tokens (grant_id);

CREATE TABLE oauth_refresh_tokens (
    token_hash BYTEA PRIMARY KEY,
    grant_id   UUID NOT NULL REFERENCES oauth_grants (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    -- Set once exchanged for a new one; kept to notice a stolen token.
    rotated_at TIMESTAMPTZ
);
CREATE INDEX oauth_refresh_tokens_grant_id_idx ON oauth_refresh_tokens (grant_id);
