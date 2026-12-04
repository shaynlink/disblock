-- Durable, one-shot bot tasks. A task emits a named custom event at `run_at`.
-- Keeping the payload native JSON lets dynamic tasks survive restarts without
-- serializing executable program steps into the database.
CREATE TABLE bot_scheduled_tasks (
    id          UUID PRIMARY KEY,
    bot_id      UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    event_name  TEXT NOT NULL,
    payload     JSONB NOT NULL,
    run_at      TIMESTAMPTZ NOT NULL,
    cancelled_at TIMESTAMPTZ,
    executed_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX bot_scheduled_tasks_due_idx
    ON bot_scheduled_tasks (bot_id, run_at)
    WHERE cancelled_at IS NULL AND executed_at IS NULL;
