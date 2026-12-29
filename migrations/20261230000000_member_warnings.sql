-- Warnings that moderators give to the members of a server through a bot. `number` names
-- a warning among those of its member; `moderator_id` is null when the bot gave it by
-- itself. The runs of an environment are planned one at a time, so numbers do not collide.
CREATE TABLE member_warnings (
    environment_id UUID NOT NULL REFERENCES bot_environments (id) ON DELETE CASCADE,
    guild_id BIGINT NOT NULL,
    member_id BIGINT NOT NULL,
    number INTEGER NOT NULL CHECK (number > 0),
    moderator_id BIGINT,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (environment_id, guild_id, member_id, number)
);
