-- Encrypted HMAC signing secrets for per-bot incoming webhook endpoints.
-- Secrets are sealed with AES-256-GCM bound to bot_id and webhook_name.
CREATE TABLE bot_webhook_secrets (
    bot_id            UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    webhook_name      TEXT NOT NULL,
    secret_nonce      BYTEA NOT NULL,
    secret_ciphertext BYTEA NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (bot_id, webhook_name)
);
