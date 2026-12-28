-- When each repeating trigger of an environment was last due, so that its timer
-- survives a restart. `schedule` is the trigger's name in the activity log,
-- such as "every 7 days" or "every day at 09:00 (Europe/Paris)".
CREATE TABLE bot_schedules (
    environment_id UUID NOT NULL REFERENCES bot_environments (id) ON DELETE CASCADE,
    schedule TEXT NOT NULL,
    last_due_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (environment_id, schedule)
);
