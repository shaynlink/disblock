-- Each bot has a Cloud of its own, with the space of its plan: an image belongs
-- to a bot, and no longer to an account. No release had a Cloud before this, so
-- only images imported while testing are dropped, and their files with them.
DELETE FROM media;

DROP INDEX media_owner_created_idx, media_owner_sha256_key, media_owner_source_sha256_key;

ALTER TABLE media
    DROP COLUMN owner_id,
    ADD COLUMN bot_id UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE;

CREATE INDEX media_bot_created_idx ON media (bot_id, created_at DESC, id DESC);
-- A bot stores the same image once.
CREATE UNIQUE INDEX media_bot_sha256_key
    ON media (bot_id, sha256) WHERE ready_at IS NOT NULL;
CREATE UNIQUE INDEX media_bot_source_sha256_key
    ON media (bot_id, source_sha256) WHERE ready_at IS NOT NULL;

-- A row can now go with its bot, or with the whole account.
CREATE OR REPLACE FUNCTION queue_media_deletion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO media_deletions (object_key, delete_after)
    VALUES
        ('media/' || OLD.bot_id || '/' || OLD.id, now()),
        -- The address to upload to can still be used for a few minutes.
        ('incoming/' || OLD.id, now() + interval '15 minutes')
    ON CONFLICT (object_key) DO NOTHING;
    RETURN NULL;
END;
$$;
