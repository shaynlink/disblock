-- Outgoing webhooks: the addresses a bot's owner has Disblock call when
-- something happens to the bot, and each call to make.

CREATE TABLE outgoing_webhooks (
    id                UUID PRIMARY KEY,
    bot_id            UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    url               TEXT NOT NULL,
    events            TEXT[] NOT NULL CHECK (cardinality(events) > 0),
    secret_nonce      BYTEA NOT NULL,
    secret_ciphertext BYTEA NOT NULL,
    enabled           BOOLEAN NOT NULL DEFAULT TRUE,
    -- Set when Disblock turned the webhook off, because its address kept failing.
    gave_up_at        TIMESTAMPTZ,
    -- The first failure since the last delivery that got through.
    failing_since     TIMESTAMPTZ,
    -- The runs up to here were already looked at for `runs.failed`.
    runs_seen_until   TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX outgoing_webhooks_bot_id_idx ON outgoing_webhooks (bot_id);

CREATE TABLE webhook_deliveries (
    id              UUID PRIMARY KEY,
    webhook_id      UUID NOT NULL REFERENCES outgoing_webhooks (id) ON DELETE CASCADE,
    event           TEXT NOT NULL,
    payload         JSONB NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'delivered', 'failed')),
    attempts        INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- What the last attempt got: an HTTP status, or why there was none.
    response_status INTEGER,
    error           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX webhook_deliveries_pending_idx
    ON webhook_deliveries (webhook_id, next_attempt_at, id) WHERE status = 'pending';
CREATE INDEX webhook_deliveries_webhook_id_created_at_idx
    ON webhook_deliveries (webhook_id, created_at DESC, id);
CREATE INDEX webhook_deliveries_created_at_idx ON webhook_deliveries (created_at);

-- The limit the bot's webhooks were last told it reached this month, so each
-- limit is told once, and again only after credits or a plan raised it.
ALTER TABLE bot_execution_usage ADD COLUMN told_limit INTEGER;
