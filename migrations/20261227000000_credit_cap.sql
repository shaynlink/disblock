-- The most credits a bot may spend in a calendar month (UTC), chosen by its
-- owner. NULL sets no cap: the wallet is the only limit. 0 spends none.
ALTER TABLE bots
    ADD COLUMN monthly_credit_cap_cents BIGINT CHECK (monthly_credit_cap_cents >= 0);
