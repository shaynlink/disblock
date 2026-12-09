-- A gateway session belongs to one Discord application: production and test
-- each resume their own. Existing sessions are production's, whose
-- environment shares the bot's id.
DELETE FROM gateway_sessions s
WHERE NOT EXISTS (SELECT 1 FROM bot_environments e WHERE e.id = s.bot_id);

ALTER TABLE gateway_sessions
    DROP CONSTRAINT gateway_sessions_bot_id_fkey;
ALTER TABLE gateway_sessions
    RENAME COLUMN bot_id TO environment_id;
ALTER TABLE gateway_sessions
    ADD CONSTRAINT gateway_sessions_environment_id_fkey
        FOREIGN KEY (environment_id) REFERENCES bot_environments (id) ON DELETE CASCADE;
