-- One owner per fact. A bot's environments hold what the runtime runs and
-- reports: the application's token and interaction key, the status, and the
-- deployed version whose program runs. `bots` keeps the bot's identity
-- (owner, production application, name, avatar) and its settings.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM bots b
        WHERE NOT EXISTS (
            SELECT 1 FROM bot_environments e
            WHERE e.bot_id = b.id AND e.slug = 'production'
        )
    ) THEN
        RAISE EXCEPTION 'every bot needs a production environment before its runtime columns are dropped';
    END IF;
END
$$;

-- Replacing a token and backfilling an interaction key wrote to `bots` only:
-- the production environment takes those latest values before they go.
UPDATE bot_environments e
SET token_nonce = b.token_nonce,
    token_ciphertext = b.token_ciphertext,
    interaction_public_key = CASE
        WHEN b.interaction_public_key <> '' THEN b.interaction_public_key
        ELSE e.interaction_public_key
    END,
    updated_at = now()
FROM bots b
WHERE e.bot_id = b.id AND e.slug = 'production';

ALTER TABLE bots
    DROP COLUMN token_nonce,
    DROP COLUMN token_ciphertext,
    DROP COLUMN interaction_public_key,
    DROP COLUMN status,
    DROP COLUMN status_detail,
    DROP COLUMN program;
