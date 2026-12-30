-- What went wrong, in both languages of the dashboard: the existing columns
-- hold the English. Rows saved before this migration have no French.
ALTER TABLE executions ADD COLUMN error_fr TEXT;
ALTER TABLE bot_environments ADD COLUMN status_detail_fr TEXT;
ALTER TABLE bot_deployments ADD COLUMN detail_fr TEXT;
