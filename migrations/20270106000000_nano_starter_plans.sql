-- Two plans between Free and Pro.
ALTER TABLE bot_subscriptions
    DROP CONSTRAINT bot_subscriptions_plan_check,
    ADD CONSTRAINT bot_subscriptions_plan_check
        CHECK (plan IN ('nano', 'starter', 'pro', 'ultra', 'max'));
