-- Version references from deployment state must not block deleting a bot or
-- pruning its version history.
--
-- A deployment record outlives the version it shipped: history retention may
-- prune that version later, and the record then keeps its outcome and Discord
-- payload without a version to roll back to.
ALTER TABLE bot_deployments
    ALTER COLUMN version_id DROP NOT NULL,
    DROP CONSTRAINT bot_deployments_version_id_fkey,
    ADD CONSTRAINT bot_deployments_version_id_fkey
        FOREIGN KEY (version_id) REFERENCES bot_versions (id) ON DELETE SET NULL;
CREATE INDEX bot_deployments_version_id_idx ON bot_deployments (version_id);

-- The live version of an environment stays protected from pruning, but the
-- check runs at the end of the statement: deleting a bot removes its
-- environments and versions in one cascade, whatever their order.
ALTER TABLE bot_environments
    DROP CONSTRAINT bot_environments_deployed_version_id_fkey,
    ADD CONSTRAINT bot_environments_deployed_version_id_fkey
        FOREIGN KEY (deployed_version_id) REFERENCES bot_versions (id) ON DELETE NO ACTION;
CREATE INDEX bot_environments_deployed_version_id_idx ON bot_environments (deployed_version_id);
