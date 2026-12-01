-- Disblock is pre-production: v1 Blockly programs are deliberately incompatible
-- with the Discord capability registry introduced by program v2.
DELETE FROM bot_versions;

UPDATE bots
SET workspace = '{"schema_version": 2}'::jsonb,
    program = '{"handlers": [], "subflows": []}'::jsonb,
    enabled = false,
    status = 'stopped',
    status_detail = 'Reset for Discord Platform v2',
    updated_at = now();
