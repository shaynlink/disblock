-- What a program stores belongs to the environment that ran it: a test
-- application never reads or writes production's variables, secrets, tasks,
-- debounces, webhook secrets or metrics. Existing rows are production's,
-- whose environment shares the bot's id, so the secrets sealed against the
-- bot's id still open against the environment's.
--
-- Executions keep their bot: plans, quotas and the admin panels count a bot's
-- runs across its environments. The pair is checked against the environment,
-- so a run can never be filed under another bot's environment.

ALTER TABLE bot_environments
    ADD CONSTRAINT bot_environments_id_bot_id_key UNIQUE (id, bot_id);

-- Persistent variables.
ALTER TABLE bot_variables ADD COLUMN environment_id UUID;
UPDATE bot_variables v
SET environment_id = e.id
FROM bot_environments e
WHERE e.bot_id = v.bot_id AND e.slug = 'production';
ALTER TABLE bot_variables
    ALTER COLUMN environment_id SET NOT NULL,
    DROP CONSTRAINT bot_variables_pkey,
    DROP COLUMN bot_id,
    ADD CONSTRAINT bot_variables_environment_id_fkey
        FOREIGN KEY (environment_id) REFERENCES bot_environments (id) ON DELETE CASCADE,
    ADD PRIMARY KEY (environment_id, guild_id, user_id, scope, name);

-- Encrypted secrets for outbound requests.
ALTER TABLE bot_secrets ADD COLUMN environment_id UUID;
UPDATE bot_secrets s
SET environment_id = e.id
FROM bot_environments e
WHERE e.bot_id = s.bot_id AND e.slug = 'production';
ALTER TABLE bot_secrets
    ALTER COLUMN environment_id SET NOT NULL,
    DROP CONSTRAINT bot_secrets_pkey,
    DROP COLUMN bot_id,
    ADD CONSTRAINT bot_secrets_environment_id_fkey
        FOREIGN KEY (environment_id) REFERENCES bot_environments (id) ON DELETE CASCADE,
    ADD PRIMARY KEY (environment_id, name);

-- Incoming webhook signing secrets. Each environment receives its webhooks on
-- its own URL, `/webhooks/{environment_id}/{name}`.
ALTER TABLE bot_webhook_secrets ADD COLUMN environment_id UUID;
UPDATE bot_webhook_secrets s
SET environment_id = e.id
FROM bot_environments e
WHERE e.bot_id = s.bot_id AND e.slug = 'production';
ALTER TABLE bot_webhook_secrets
    ALTER COLUMN environment_id SET NOT NULL,
    DROP CONSTRAINT bot_webhook_secrets_pkey,
    DROP COLUMN bot_id,
    ADD CONSTRAINT bot_webhook_secrets_environment_id_fkey
        FOREIGN KEY (environment_id) REFERENCES bot_environments (id) ON DELETE CASCADE,
    ADD PRIMARY KEY (environment_id, webhook_name);

-- Counters written by the Increment Metric block.
ALTER TABLE bot_custom_metrics ADD COLUMN environment_id UUID;
UPDATE bot_custom_metrics m
SET environment_id = e.id
FROM bot_environments e
WHERE e.bot_id = m.bot_id AND e.slug = 'production';
DROP INDEX bot_custom_metrics_bot_id_updated_at_idx;
ALTER TABLE bot_custom_metrics
    ALTER COLUMN environment_id SET NOT NULL,
    DROP CONSTRAINT bot_custom_metrics_pkey,
    DROP COLUMN bot_id,
    ADD CONSTRAINT bot_custom_metrics_environment_id_fkey
        FOREIGN KEY (environment_id) REFERENCES bot_environments (id) ON DELETE CASCADE,
    ADD PRIMARY KEY (environment_id, name);
CREATE INDEX bot_custom_metrics_environment_id_updated_at_idx
    ON bot_custom_metrics (environment_id, updated_at DESC);

-- Durable tasks, claimed by the runtime of the environment that scheduled them.
ALTER TABLE bot_scheduled_tasks ADD COLUMN environment_id UUID;
UPDATE bot_scheduled_tasks t
SET environment_id = e.id
FROM bot_environments e
WHERE e.bot_id = t.bot_id AND e.slug = 'production';
DROP INDEX bot_scheduled_tasks_due_idx;
ALTER TABLE bot_scheduled_tasks
    ALTER COLUMN environment_id SET NOT NULL,
    DROP COLUMN bot_id,
    ADD CONSTRAINT bot_scheduled_tasks_environment_id_fkey
        FOREIGN KEY (environment_id) REFERENCES bot_environments (id) ON DELETE CASCADE;
CREATE INDEX bot_scheduled_tasks_due_idx
    ON bot_scheduled_tasks (environment_id, run_at)
    WHERE cancelled_at IS NULL AND executed_at IS NULL;
-- Deleting an environment finds its finished tasks too.
CREATE INDEX bot_scheduled_tasks_environment_id_idx
    ON bot_scheduled_tasks (environment_id);

-- Debounce keys, which point at a pending task of the same environment.
ALTER TABLE bot_debounces ADD COLUMN environment_id UUID;
UPDATE bot_debounces d
SET environment_id = e.id
FROM bot_environments e
WHERE e.bot_id = d.bot_id AND e.slug = 'production';
ALTER TABLE bot_debounces
    ALTER COLUMN environment_id SET NOT NULL,
    DROP CONSTRAINT bot_debounces_pkey,
    DROP COLUMN bot_id,
    ADD CONSTRAINT bot_debounces_environment_id_fkey
        FOREIGN KEY (environment_id) REFERENCES bot_environments (id) ON DELETE CASCADE,
    ADD PRIMARY KEY (environment_id, scope, scope_id, key);

-- Execution history, shown per environment.
ALTER TABLE executions ADD COLUMN environment_id UUID;
UPDATE executions x
SET environment_id = e.id
FROM bot_environments e
WHERE e.bot_id = x.bot_id AND e.slug = 'production';
ALTER TABLE executions
    ALTER COLUMN environment_id SET NOT NULL,
    ADD CONSTRAINT executions_environment_id_bot_id_fkey
        FOREIGN KEY (environment_id, bot_id) REFERENCES bot_environments (id, bot_id)
        ON DELETE CASCADE;
CREATE INDEX executions_environment_id_created_at_idx
    ON executions (environment_id, created_at DESC);
