-- What the buttons that Disblock answers itself need for 15 minutes: the rest of a
-- run that asked for a confirmation, or the pages of a list. `user_id` is the
-- Discord account that may click. The state is kept as text (JSON, not JSONB): the
-- texts of a run may hold characters that JSONB refuses.
CREATE TABLE pending_interactions (
    id UUID PRIMARY KEY,
    environment_id UUID NOT NULL REFERENCES bot_environments (id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('confirmation', 'pages')),
    state JSON NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '15 minutes'
);

CREATE INDEX pending_interactions_environment_idx
    ON pending_interactions (environment_id, created_at, id);
CREATE INDEX pending_interactions_expires_idx ON pending_interactions (expires_at);
