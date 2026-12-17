-- The images an account keeps in its Cloud, for its bots to show. The files
-- are in object storage: this holds what they are and who owns them.
CREATE TABLE media (
    id            UUID PRIMARY KEY,
    owner_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    -- As announced, then as checked by the server once `ready_at` is set.
    content_type  TEXT NOT NULL,
    bytes         BIGINT NOT NULL,
    width         INT,
    height        INT,
    -- SHA-256 of the stored file.
    sha256        BYTEA,
    -- SHA-256 of the file the owner picked, before their browser reduced it.
    source_sha256 BYTEA NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Until then the upload is awaited: it holds room in the quota, and is
    -- dropped when it never comes.
    ready_at      TIMESTAMPTZ,
    CONSTRAINT media_name_check CHECK (char_length(name) BETWEEN 1 AND 100),
    CONSTRAINT media_content_type_check
        CHECK (content_type IN ('image/webp', 'image/png', 'image/jpeg')),
    CONSTRAINT media_bytes_check CHECK (bytes > 0),
    CONSTRAINT media_source_sha256_check CHECK (octet_length(source_sha256) = 32),
    CONSTRAINT media_ready_check CHECK (
        ready_at IS NULL
        OR (width > 0 AND height > 0 AND sha256 IS NOT NULL AND octet_length(sha256) = 32)
    )
);

CREATE INDEX media_owner_created_idx ON media (owner_id, created_at DESC, id DESC);
CREATE INDEX media_awaited_idx ON media (created_at) WHERE ready_at IS NULL;
-- An account stores the same image once.
CREATE UNIQUE INDEX media_owner_sha256_key
    ON media (owner_id, sha256) WHERE ready_at IS NOT NULL;
CREATE UNIQUE INDEX media_owner_source_sha256_key
    ON media (owner_id, source_sha256) WHERE ready_at IS NOT NULL;

-- Files to delete from object storage. A row of `media` can go with its whole
-- account: the files are remembered here until the storage confirms.
CREATE TABLE media_deletions (
    object_key   TEXT PRIMARY KEY,
    delete_after TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX media_deletions_due_idx ON media_deletions (delete_after);

CREATE FUNCTION queue_media_deletion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO media_deletions (object_key, delete_after)
    VALUES
        ('media/' || OLD.owner_id || '/' || OLD.id, now()),
        -- The address to upload to can still be used for a few minutes.
        ('incoming/' || OLD.id, now() + interval '15 minutes')
    ON CONFLICT (object_key) DO NOTHING;
    RETURN NULL;
END;
$$;

CREATE TRIGGER media_deletion
    AFTER DELETE ON media
    FOR EACH ROW EXECUTE FUNCTION queue_media_deletion();
