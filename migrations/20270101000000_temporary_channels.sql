-- Voice channels that a bot created for a member and deletes once they are empty. The row
-- is written before Discord is asked for the channel: `channel_id` is null until its answer
-- is known, and `name` finds the channel again if the process stops in between.
CREATE TABLE temporary_channels (
    id UUID PRIMARY KEY,
    environment_id UUID NOT NULL REFERENCES bot_environments (id) ON DELETE CASCADE,
    guild_id BIGINT NOT NULL,
    channel_id BIGINT,
    name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- When to check whether it is still in use, or to try deleting it again.
    check_after TIMESTAMPTZ NOT NULL DEFAULT now() + interval '1 minute',
    CHECK (num_nonnulls(channel_id, name) = 1),
    UNIQUE (environment_id, channel_id)
);

CREATE INDEX temporary_channels_guild ON temporary_channels (environment_id, guild_id);
