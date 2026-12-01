-- Saved snapshots of a bot's block workspace and program for version history and restore.
CREATE TABLE bot_versions (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bot_id        UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    version       INTEGER NOT NULL CHECK (version > 0),
    summary       TEXT NOT NULL DEFAULT '',
    handler_count INTEGER NOT NULL DEFAULT 0 CHECK (handler_count >= 0),
    subflow_count INTEGER NOT NULL DEFAULT 0 CHECK (subflow_count >= 0),
    workspace     JSONB NOT NULL,
    program       JSONB NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (bot_id, version)
);
CREATE INDEX bot_versions_bot_id_version_idx ON bot_versions (bot_id, version DESC);
