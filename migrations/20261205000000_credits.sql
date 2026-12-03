-- Prepaid credits, per account: top-ups bought through Stripe Checkout and
-- spent on executions past a bot's monthly quota. Never billed after the fact,
-- so the balance can't go below zero.
CREATE TABLE credit_wallets (
    user_id UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    balance_cents BIGINT NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every change to a wallet: the balance is the sum of its rows.
CREATE TABLE credit_ledger (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    delta_cents BIGINT NOT NULL CHECK (delta_cents <> 0),
    reason TEXT NOT NULL CHECK (reason IN ('top_up', 'executions')),
    bot_id UUID REFERENCES bots (id) ON DELETE SET NULL,
    executions INTEGER CHECK (executions > 0),
    -- One top-up per Checkout Session, however often Stripe delivers it.
    stripe_checkout_session_id TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((reason = 'top_up') = (stripe_checkout_session_id IS NOT NULL)),
    CHECK ((reason = 'executions') = (executions IS NOT NULL))
);

CREATE INDEX credit_ledger_user_created ON credit_ledger (user_id, created_at DESC);
