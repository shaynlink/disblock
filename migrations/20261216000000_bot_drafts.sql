-- The editor's working copy of a bot's blocks, saved as its owner types.
--
-- `bots.workspace` stays what the owner last saved and deployed. A draft holds
-- the changes made since: it never runs, it may be incomplete, and saving the
-- program removes it.
CREATE TABLE bot_drafts (
    bot_id     UUID PRIMARY KEY REFERENCES bots (id) ON DELETE CASCADE,
    workspace  JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT bot_drafts_workspace_check CHECK (jsonb_typeof(workspace) = 'object')
);
