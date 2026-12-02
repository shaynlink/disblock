-- Persistent values may be short-lived (verification codes, reservations, sessions).
ALTER TABLE bot_variables ADD COLUMN expires_at TIMESTAMPTZ;

CREATE INDEX bot_variables_expiry_idx
    ON bot_variables (expires_at)
    WHERE expires_at IS NOT NULL;
