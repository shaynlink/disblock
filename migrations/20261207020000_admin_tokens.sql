-- Admin access is granted per personal token via the private admin listener,
-- never via a Discord session flag.
ALTER TABLE users DROP COLUMN is_admin;

-- Only a SHA-256 of the token is stored, never the token itself.
CREATE TABLE admin_tokens (
    id           UUID PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    label        TEXT NOT NULL,
    token_hash   BYTEA NOT NULL UNIQUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ
);
CREATE INDEX admin_tokens_user_id_idx ON admin_tokens (user_id);

-- Default privileges on Neon grant disblock_app write access to new tables.
-- Lock admin_tokens down so the running server can only verify tokens and
-- stamp last_used_at, while provisioning stays isolated in disblock_token_admin.
REVOKE ALL ON TABLE admin_tokens FROM PUBLIC;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'disblock_app') THEN
        REVOKE ALL ON TABLE admin_tokens FROM disblock_app;
        GRANT SELECT ON TABLE admin_tokens TO disblock_app;
        GRANT UPDATE (last_used_at) ON TABLE admin_tokens TO disblock_app;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'disblock_token_admin') THEN
        REVOKE ALL ON TABLE admin_tokens FROM disblock_token_admin;
        GRANT SELECT (id, user_id, label, created_at, last_used_at, revoked_at)
            ON TABLE admin_tokens TO disblock_token_admin;
        GRANT INSERT (id, user_id, label, token_hash)
            ON TABLE admin_tokens TO disblock_token_admin;
        GRANT UPDATE (revoked_at)
            ON TABLE admin_tokens TO disblock_token_admin;
        GRANT DELETE
            ON TABLE admin_tokens TO disblock_token_admin;
        GRANT SELECT (id, discord_id, username)
            ON TABLE users TO disblock_token_admin;
    END IF;
END $$;
