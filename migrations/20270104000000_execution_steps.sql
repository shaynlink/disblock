-- What each run did, action by action, for the bot's analytics page. Kept and deleted with the
-- run: runs saved before this have none.
ALTER TABLE executions
    ADD COLUMN steps  JSONB,
    -- The run wrote a line for its owner with a log, trace or duration block.
    ADD COLUMN logged BOOLEAN NOT NULL DEFAULT false;

-- The log of a bot: the runs that wrote a line or failed, among many that did neither.
CREATE INDEX executions_log_idx
    ON executions (environment_id, created_at DESC, id DESC)
    WHERE logged OR NOT success;
