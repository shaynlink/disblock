-- Admin expansion: marketing attribution & campaigns, referral rewards (#33),
-- user governance (ban, admin notes, admin credit adjustments), capacity economics,
-- and cached external provider monitoring snapshots.

-- 1. User governance, marketing attribution, and referral identity.
ALTER TABLE users
    ADD COLUMN admin_note TEXT,
    ADD COLUMN banned_at TIMESTAMPTZ,
    ADD COLUMN ban_reason TEXT,
    ADD COLUMN banned_by UUID REFERENCES users (id) ON DELETE SET NULL,
    ADD COLUMN signup_source TEXT,
    ADD COLUMN signup_medium TEXT,
    ADD COLUMN signup_campaign TEXT,
    ADD COLUMN signup_term TEXT,
    ADD COLUMN signup_content TEXT,
    ADD COLUMN signup_referrer TEXT,
    ADD COLUMN landing_path TEXT,
    ADD COLUMN campaign_code TEXT,
    ADD COLUMN referral_code TEXT UNIQUE DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 10),
    ADD COLUMN referred_by UUID REFERENCES users (id) ON DELETE SET NULL;

UPDATE users
SET referral_code = substr(replace(id::text, '-', ''), 1, 10)
WHERE referral_code IS NULL;

ALTER TABLE users
    ALTER COLUMN referral_code SET NOT NULL,
    ADD CONSTRAINT users_no_self_referral CHECK (referred_by IS NULL OR referred_by <> id);

CREATE INDEX users_referred_by_idx ON users (referred_by) WHERE referred_by IS NOT NULL;
CREATE INDEX users_banned_idx ON users (banned_at) WHERE banned_at IS NOT NULL;
CREATE INDEX users_signup_source_idx ON users (signup_source, created_at DESC);
CREATE INDEX users_campaign_code_idx ON users (campaign_code) WHERE campaign_code IS NOT NULL;

-- Track which ready-made template seeded a bot when available.
ALTER TABLE bots
    ADD COLUMN source_template TEXT;

CREATE INDEX bots_source_template_idx ON bots (source_template) WHERE source_template IS NOT NULL;

-- 2. Marketing campaigns & promo codes.
CREATE TABLE marketing_campaigns (
    id                        UUID PRIMARY KEY,
    slug                      TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
    name                      TEXT NOT NULL,
    channel                   TEXT NOT NULL,
    utm_source                TEXT NOT NULL DEFAULT '',
    utm_medium                TEXT NOT NULL DEFAULT '',
    utm_campaign              TEXT NOT NULL DEFAULT '',
    target_path               TEXT NOT NULL DEFAULT '/',
    promo_code                TEXT UNIQUE,
    bonus_credits_cents       BIGINT NOT NULL DEFAULT 0 CHECK (bonus_credits_cents >= 0),
    stripe_coupon_id          TEXT,
    stripe_promotion_code_id  TEXT,
    budget_cents              BIGINT NOT NULL DEFAULT 0 CHECK (budget_cents >= 0),
    active                    BOOLEAN NOT NULL DEFAULT true,
    notes                     TEXT NOT NULL DEFAULT '',
    created_by                UUID REFERENCES users (id) ON DELETE SET NULL,
    created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX marketing_campaigns_created_idx ON marketing_campaigns (created_at DESC);

-- 3. Referrals (#33 in docs/v1-blueprint.md): €5 reward (500 cents) once a referred
-- account completes its first paid subscription or top-up, up to 20 per UTC year.
CREATE TABLE referral_rewards (
    id                UUID PRIMARY KEY,
    referrer_id       UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    referred_id       UUID NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    status            TEXT NOT NULL CHECK (status IN ('pending', 'rewarded', 'rejected')),
    reward_cents      BIGINT NOT NULL DEFAULT 500 CHECK (reward_cents >= 0),
    discount_applied  BOOLEAN NOT NULL DEFAULT false,
    rejection_reason  TEXT,
    stripe_event_id   TEXT,
    rewarded_at       TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (referrer_id <> referred_id)
);

CREATE INDEX referral_rewards_referrer_idx ON referral_rewards (referrer_id, created_at DESC);
CREATE INDEX referral_rewards_status_idx ON referral_rewards (status, created_at DESC);

CREATE TABLE marketing_promo_redemptions (
    id                    UUID PRIMARY KEY,
    campaign_id           UUID REFERENCES marketing_campaigns (id) ON DELETE SET NULL,
    user_id               UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code                  TEXT NOT NULL,
    credits_granted_cents BIGINT NOT NULL DEFAULT 0 CHECK (credits_granted_cents >= 0),
    redeemed_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, code)
);

-- 4. Extend credit_ledger so manual admin adjustments, referral rewards, and
-- promotional grants share the same immutable sum-of-ledger guarantee.
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    FOR constraint_name IN
        SELECT c.conname
        FROM pg_constraint c
        WHERE c.conrelid = 'credit_ledger'::regclass
          AND c.contype = 'c'
    LOOP
        EXECUTE format('ALTER TABLE credit_ledger DROP CONSTRAINT %I', constraint_name);
    END LOOP;
END $$;

ALTER TABLE credit_ledger
    ADD COLUMN note TEXT,
    ADD COLUMN admin_id UUID REFERENCES users (id) ON DELETE SET NULL,
    ADD COLUMN referral_reward_id UUID REFERENCES referral_rewards (id) ON DELETE SET NULL,
    ADD CONSTRAINT credit_ledger_delta_nonzero CHECK (delta_cents <> 0),
    ADD CONSTRAINT credit_ledger_reason_check CHECK (
        reason IN ('top_up', 'executions', 'admin_adjustment', 'referral_reward', 'promo')
    ),
    ADD CONSTRAINT credit_ledger_top_up_session_check CHECK (
        (reason = 'top_up') = (stripe_checkout_session_id IS NOT NULL)
    ),
    ADD CONSTRAINT credit_ledger_executions_count_check CHECK (
        (reason = 'executions') = (executions IS NOT NULL)
    ),
    ADD CONSTRAINT credit_ledger_executions_positive CHECK (executions IS NULL OR executions > 0),
    ADD CONSTRAINT credit_ledger_referral_reward_check CHECK (
        (reason = 'referral_reward') = (referral_reward_id IS NOT NULL)
    );

-- 5. Unit-economics & capacity modeling inputs alongside existing cost guards.
ALTER TABLE admin_settings
    ADD COLUMN monthly_infra_cost_cents BIGINT NOT NULL DEFAULT 2500
        CHECK (monthly_infra_cost_cents >= 0),
    ADD COLUMN free_bot_monthly_cost_cents BIGINT NOT NULL DEFAULT 0
        CHECK (free_bot_monthly_cost_cents >= 0),
    ADD COLUMN target_gross_margin_pct INTEGER NOT NULL DEFAULT 30
        CHECK (target_gross_margin_pct BETWEEN 0 AND 95);

-- 6. Latest aggregated status/metrics snapshot for each external provider & service.
CREATE TABLE provider_snapshots (
    provider   TEXT PRIMARY KEY,
    configured BOOLEAN NOT NULL DEFAULT false,
    status     TEXT NOT NULL CHECK (status IN ('healthy', 'degraded', 'down', 'unconfigured')),
    latency_ms INTEGER,
    summary    JSONB NOT NULL DEFAULT '{}'::jsonb,
    error      TEXT,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
