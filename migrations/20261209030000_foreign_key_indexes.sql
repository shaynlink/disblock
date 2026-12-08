-- Every foreign key below is ON DELETE SET NULL: deleting a user, bot,
-- campaign or referral reward looks the referencing rows up by that column.
-- Without an index each delete scans the whole table. The columns are null on
-- most rows, so the indexes skip nulls.
CREATE INDEX bot_deployments_deployed_by_idx
    ON bot_deployments (deployed_by) WHERE deployed_by IS NOT NULL;
CREATE INDEX credit_ledger_bot_id_idx
    ON credit_ledger (bot_id) WHERE bot_id IS NOT NULL;
CREATE INDEX credit_ledger_admin_id_idx
    ON credit_ledger (admin_id) WHERE admin_id IS NOT NULL;
CREATE INDEX credit_ledger_referral_reward_id_idx
    ON credit_ledger (referral_reward_id) WHERE referral_reward_id IS NOT NULL;
CREATE INDEX admin_audit_admin_id_idx
    ON admin_audit (admin_id) WHERE admin_id IS NOT NULL;
CREATE INDEX admin_settings_updated_by_idx
    ON admin_settings (updated_by) WHERE updated_by IS NOT NULL;
CREATE INDEX users_banned_by_idx
    ON users (banned_by) WHERE banned_by IS NOT NULL;
CREATE INDEX marketing_campaigns_created_by_idx
    ON marketing_campaigns (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX marketing_promo_redemptions_campaign_id_idx
    ON marketing_promo_redemptions (campaign_id) WHERE campaign_id IS NOT NULL;

-- UNIQUE (bot_id, slug) already serves lookups by bot_id.
DROP INDEX bot_environments_bot_id_idx;
