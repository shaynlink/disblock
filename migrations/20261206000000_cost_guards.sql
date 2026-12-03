-- Cost guards (docs/v1-blueprint.md, workstream C).

-- Admins are granted with SQL only (docs/operations.md). A user waits on the
-- waiting list until admitted_at is set; accounts that exist are admitted.
ALTER TABLE users
    ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN admitted_at TIMESTAMPTZ;
UPDATE users SET admitted_at = created_at;
CREATE INDEX users_waiting_idx ON users (created_at, id) WHERE admitted_at IS NULL;

-- The settings admins change without a deploy: one row, with the defaults
-- decided on 3 December 2026.
CREATE TABLE admin_settings (
    id                          BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
    free_signups_open           BOOLEAN NOT NULL DEFAULT true,
    max_active_free_bots        INTEGER NOT NULL DEFAULT 500 CHECK (max_active_free_bots >= 0),
    free_executions_per_minute  INTEGER NOT NULL DEFAULT 60 CHECK (free_executions_per_minute > 0),
    paid_executions_per_minute  INTEGER NOT NULL DEFAULT 600 CHECK (paid_executions_per_minute > 0),
    suspend_after_minutes       INTEGER NOT NULL DEFAULT 5 CHECK (suspend_after_minutes > 0),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by                  UUID REFERENCES users (id) ON DELETE SET NULL
);
INSERT INTO admin_settings DEFAULT VALUES;

-- Every change an admin makes.
CREATE TABLE admin_audit (
    id          BIGSERIAL PRIMARY KEY,
    admin_id    UUID REFERENCES users (id) ON DELETE SET NULL,
    action      TEXT NOT NULL,
    target      UUID,
    detail      JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_created_idx ON admin_audit (created_at DESC);

-- A suspended bot does not run until it is resumed: automatically for running
-- over the per-minute limit, or by an admin, with a note for its owner.
ALTER TABLE bots
    ADD COLUMN suspended_at TIMESTAMPTZ,
    ADD COLUMN suspension_reason TEXT CHECK (suspension_reason IN ('rate_limit', 'admin')),
    ADD COLUMN suspension_note TEXT,
    ADD CONSTRAINT bots_suspension_reason
        CHECK ((suspended_at IS NULL) = (suspension_reason IS NULL));
