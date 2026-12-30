-- The Discord server a run happened in, for each server's activity on the bot's Servers page.
-- Empty outside a server (private messages, schedules, webhooks) and for runs saved before this.
ALTER TABLE executions ADD COLUMN guild_id BIGINT;

CREATE INDEX executions_environment_id_guild_id_created_at_idx
    ON executions (environment_id, guild_id, created_at DESC)
    WHERE guild_id IS NOT NULL;
