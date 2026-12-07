-- A debounce keeps only the most recent delayed custom event for one scoped key.
-- The scheduled task remains the durable source of truth; this table only points at the
-- pending task so a later event can cancel and replace it atomically.
CREATE TABLE bot_debounces (
    bot_id      UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    scope       TEXT NOT NULL CHECK (scope <> 'local'),
    scope_id    TEXT NOT NULL,
    key         TEXT NOT NULL,
    task_id     UUID NOT NULL REFERENCES bot_scheduled_tasks (id) ON DELETE CASCADE,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (bot_id, scope, scope_id, key)
);

CREATE INDEX bot_debounces_task_id_idx ON bot_debounces (task_id);
