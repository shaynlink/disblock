-- Who is in which voice channel at `sequence`, by server: {"server": {"member": channel}}.
-- Discord only tells it when a session starts, so a restart that resumes the session reads it
-- here. NULL when the bot follows no voice event.
ALTER TABLE gateway_sessions ADD COLUMN voice_members JSONB;
