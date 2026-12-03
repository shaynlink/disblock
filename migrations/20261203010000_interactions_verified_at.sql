-- Set on the first signed PING Discord sends to the bot's Interactions
-- Endpoint URL, which it does when the owner saves the URL in the Developer
-- Portal. NULL means Discord has not reached the endpoint yet.
ALTER TABLE bots
    ADD COLUMN interactions_verified_at TIMESTAMPTZ;
