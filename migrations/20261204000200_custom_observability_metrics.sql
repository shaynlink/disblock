-- Small, bot-scoped counters written by the Increment Metric flow primitive.
-- They intentionally do not feed arbitrary labels into the shared telemetry backend.
CREATE TABLE bot_custom_metrics (
    bot_id      UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    name        TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 32),
    value       BIGINT NOT NULL DEFAULT 0,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (bot_id, name)
);

CREATE INDEX bot_custom_metrics_bot_id_updated_at_idx
    ON bot_custom_metrics (bot_id, updated_at DESC);
