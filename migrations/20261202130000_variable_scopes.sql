-- Variables need an explicit scope: Discord snowflakes can identify a member,
-- channel, or message, so an ID alone must not decide the storage namespace.
ALTER TABLE bot_variables ADD COLUMN scope TEXT;

-- Preserve data written before scoped storage: owner 0 was the server scope.
UPDATE bot_variables
SET scope = CASE WHEN user_id = 0 THEN 'guild' ELSE 'member' END;

ALTER TABLE bot_variables ALTER COLUMN scope SET NOT NULL;
ALTER TABLE bot_variables DROP CONSTRAINT bot_variables_pkey;
ALTER TABLE bot_variables
    ADD PRIMARY KEY (bot_id, guild_id, user_id, scope, name);
