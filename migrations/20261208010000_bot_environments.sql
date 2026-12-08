-- Deployment state is deliberately separate from a versioned bot program.
-- Existing bots receive a production environment with a snapshot of the
-- program that was live when this migration ran.
CREATE TABLE bot_environments (
    id                  UUID PRIMARY KEY,
    bot_id              UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    slug                TEXT NOT NULL CHECK (slug IN ('production', 'test')),
    application_id      TEXT NOT NULL,
    token_nonce         BYTEA NOT NULL,
    token_ciphertext    BYTEA NOT NULL,
    interaction_public_key TEXT NOT NULL DEFAULT '',
    deployed_version_id BIGINT REFERENCES bot_versions (id) ON DELETE RESTRICT,
    status              TEXT NOT NULL DEFAULT 'stopped'
                        CHECK (status IN ('stopped', 'starting', 'online', 'error')),
    status_detail       TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (bot_id, slug)
);
CREATE INDEX bot_environments_bot_id_idx ON bot_environments (bot_id);

-- Preserve the exact old live program as a deployable snapshot, even for bots
-- created after the v2 migration reset version history.
INSERT INTO bot_versions (bot_id, version, summary, handler_count, subflow_count, workspace, program)
SELECT b.id,
       COALESCE(MAX(v.version), 0) + 1,
       'Production snapshot before environments',
       jsonb_array_length(b.program->'handlers'),
       jsonb_array_length(COALESCE(b.program->'subflows', '[]'::jsonb)),
       b.workspace,
       b.program
FROM bots b
LEFT JOIN bot_versions v ON v.bot_id = b.id
GROUP BY b.id, b.workspace, b.program;

-- Reusing the bot UUID makes the one-time backfill deterministic without a
-- database UUID extension. New environments are assigned UUIDs by the API.
INSERT INTO bot_environments (
    id, bot_id, slug, application_id, token_nonce, token_ciphertext,
    interaction_public_key, deployed_version_id, status, status_detail
)
SELECT b.id,
       b.id,
       'production',
       b.application_id,
       b.token_nonce,
       b.token_ciphertext,
       b.interaction_public_key,
       v.id,
       b.status,
       b.status_detail
FROM bots b
JOIN LATERAL (
    SELECT id
    FROM bot_versions
    WHERE bot_id = b.id
    ORDER BY version DESC
    LIMIT 1
) v ON true;

CREATE TABLE bot_deployments (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    environment_id UUID NOT NULL REFERENCES bot_environments (id) ON DELETE CASCADE,
    version_id     BIGINT NOT NULL REFERENCES bot_versions (id) ON DELETE RESTRICT,
    deployed_by    UUID REFERENCES users (id) ON DELETE SET NULL,
    outcome        TEXT NOT NULL CHECK (outcome IN ('succeeded', 'failed')),
    detail         TEXT,
    discord_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX bot_deployments_environment_created_idx
    ON bot_deployments (environment_id, created_at DESC);

-- The response Discord returned at the last successful synchronization.
CREATE TABLE environment_commands (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    environment_id     UUID NOT NULL REFERENCES bot_environments (id) ON DELETE CASCADE,
    discord_command_id TEXT NOT NULL,
    guild_id           TEXT,
    name               TEXT NOT NULL,
    kind               TEXT NOT NULL,
    scope              TEXT NOT NULL CHECK (scope IN ('global', 'guild')),
    command_payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (environment_id, discord_command_id)
);
CREATE INDEX environment_commands_environment_scope_idx
    ON environment_commands (environment_id, scope, guild_id);
