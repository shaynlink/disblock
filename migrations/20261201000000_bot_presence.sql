ALTER TABLE bots
    ADD COLUMN presence_status TEXT NOT NULL DEFAULT 'online'
        CHECK (presence_status IN ('online', 'idle', 'dnd', 'invisible')),
    ADD COLUMN presence_activity_type TEXT NOT NULL DEFAULT 'none'
        CHECK (presence_activity_type IN ('none', 'playing', 'listening', 'watching', 'competing', 'custom')),
    ADD COLUMN presence_activity_text TEXT NOT NULL DEFAULT '';
