-- A plan an admin gives a bot without a payment. It replaces the plan of the
-- bot's Stripe subscription, up or down, until an admin removes it.
CREATE TABLE bot_plan_overrides (
    bot_id     UUID PRIMARY KEY REFERENCES bots (id) ON DELETE CASCADE,
    plan       TEXT NOT NULL
               CHECK (plan IN ('free', 'nano', 'starter', 'pro', 'ultra', 'max')),
    note       TEXT NOT NULL CHECK (length(note) BETWEEN 1 AND 240),
    admin_id   UUID REFERENCES users (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX bot_plan_overrides_admin_id_idx ON bot_plan_overrides (admin_id);

-- Plans given by hand in SQL before this table existed.
INSERT INTO bot_plan_overrides (bot_id, plan, note)
SELECT bot_id, plan, 'Set in SQL' FROM bot_subscriptions
WHERE stripe_subscription_id LIKE 'manual\_%' AND status IN ('active', 'trialing');
DELETE FROM bot_subscriptions WHERE stripe_subscription_id LIKE 'manual\_%';

-- The plan each bot has now, one row per bot above Free. Limits read this view;
-- `bot_subscriptions` only tells what is paid.
CREATE VIEW bot_plans AS
SELECT b.id AS bot_id, COALESCE(o.plan, s.plan) AS plan
FROM bots b
LEFT JOIN bot_plan_overrides o ON o.bot_id = b.id
LEFT JOIN bot_subscriptions s
  ON s.bot_id = b.id AND s.status IN ('active', 'trialing')
WHERE COALESCE(o.plan, s.plan, 'free') <> 'free';
