-- A version saved through the public API has a program and no blocks: the
-- editor makes them from the program when its owner opens the bot.
ALTER TABLE bot_versions ALTER COLUMN workspace DROP NOT NULL;

-- The version a draft was made from: once a later one is saved elsewhere, the
-- editor offers the draft instead of opening it.
ALTER TABLE bot_drafts ADD COLUMN base_version INTEGER;
