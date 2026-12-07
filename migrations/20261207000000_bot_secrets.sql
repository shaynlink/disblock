-- Reusable encrypted per-bot secrets, intended for outbound HTTP requests.
-- The plaintext never appears in a program, API list response, or execution log.
CREATE TABLE bot_secrets (
    bot_id            UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    name              TEXT NOT NULL,
    secret_nonce      BYTEA NOT NULL,
    secret_ciphertext BYTEA NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (bot_id, name),
    CONSTRAINT bot_secrets_name_check CHECK (name ~ '^[a-z][a-z0-9_]{0,63}$')
);
