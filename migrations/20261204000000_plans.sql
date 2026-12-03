-- Paid plans are sold per bot: the tier of an active subscription.
ALTER TABLE bot_subscriptions
    ADD COLUMN plan TEXT NOT NULL DEFAULT 'pro'
        CHECK (plan IN ('pro', 'ultra', 'max'));

-- Bots that exist when plans ship keep their gateway triggers on Free for
-- 30 days; bots created afterwards have no grace period.
ALTER TABLE bots
    ADD COLUMN gateway_grace_until TIMESTAMPTZ,
    ADD COLUMN approximate_guild_count INTEGER CHECK (approximate_guild_count >= 0),
    ADD COLUMN guild_count_checked_at TIMESTAMPTZ;
UPDATE bots SET gateway_grace_until = now() + interval '30 days';

-- Executions bought with credits on top of the plan's monthly executions.
ALTER TABLE bot_execution_usage
    ADD COLUMN extra_executions INTEGER NOT NULL DEFAULT 0 CHECK (extra_executions >= 0);
