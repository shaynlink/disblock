-- Discord signs outgoing interaction webhooks with this application-specific key.
-- The empty default keeps existing beta bots migratable; reconnecting the bot
-- refreshes the value before its endpoint can accept traffic.
ALTER TABLE bots
    ADD COLUMN interaction_public_key TEXT NOT NULL DEFAULT '';
