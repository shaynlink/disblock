-- Set when Discord answers that an environment's bot token is not valid
-- anymore, and cleared by the next accepted token. The dashboard asks the
-- owner for a new token whether or not the bot is running.
ALTER TABLE bot_environments ADD COLUMN token_rejected_at TIMESTAMPTZ;
