-- Servers an environment registers a command in, instead of registering it
-- globally. Targets are deployment data, not program logic: they stay with the
-- environment across versions, so production and test can target different
-- servers without saving a new version. A command with no row stays global.
CREATE TABLE environment_command_guild_targets (
    environment_id UUID NOT NULL REFERENCES bot_environments (id) ON DELETE CASCADE,
    command_kind   TEXT NOT NULL CHECK (command_kind IN ('chat_input', 'user', 'message')),
    command_name   TEXT NOT NULL CHECK (char_length(command_name) BETWEEN 1 AND 32),
    guild_id       TEXT NOT NULL CHECK (guild_id ~ '^[1-9][0-9]{16,19}$'),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (environment_id, command_kind, command_name, guild_id)
);
