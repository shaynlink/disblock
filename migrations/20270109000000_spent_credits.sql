-- What a bot spent in credits this month, as it was paid: until now it was
-- worked out from `extra_executions`, sold at one price for every plan.
ALTER TABLE bot_execution_usage
    ADD COLUMN credits_spent_cents BIGINT NOT NULL DEFAULT 0 CHECK (credits_spent_cents >= 0);
UPDATE bot_execution_usage
SET credits_spent_cents = extra_executions / 1000 * 50
WHERE extra_executions > 0;
