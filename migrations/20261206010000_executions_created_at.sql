-- The admin page lists the busiest bots of the last hour across every bot.
CREATE INDEX executions_created_at_idx ON executions (created_at);
