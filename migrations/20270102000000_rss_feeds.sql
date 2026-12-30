-- Recent entry fingerprints, scoped to a bot environment. No private feed content.
CREATE TABLE bot_feed_cursors (
    environment_id UUID NOT NULL REFERENCES bot_environments (id) ON DELETE CASCADE,
    feed_key TEXT NOT NULL,
    paused BOOLEAN NOT NULL DEFAULT FALSE,
    seen TEXT[] NOT NULL,
    PRIMARY KEY (environment_id, feed_key)
);
