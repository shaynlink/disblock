//! One change at a time to what an environment runs.
//!
//! A change holds a database connection while the runtime, which it waits for,
//! needs others. Changes therefore queue here before they take one: requests
//! waiting for the same environment, or many environments at once, would
//! otherwise empty the pool and stop the whole server.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

use sqlx::{PgPool, Postgres, Transaction};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};
use uuid::Uuid;

pub struct EnvironmentLocks {
    changes: Arc<Semaphore>,
    environments: Mutex<HashMap<Uuid, Arc<Semaphore>>>,
}

/// The transaction of a change, whose advisory lock also covers the other
/// instances of the server.
pub struct LockedEnvironment {
    pub tx: Transaction<'static, Postgres>,
    _change: OwnedSemaphorePermit,
    _environment: OwnedSemaphorePermit,
}

impl EnvironmentLocks {
    /// Leaves at least half of the pool's connections to everything else.
    pub fn new(db: &PgPool) -> Self {
        let connections = db.options().get_max_connections() as usize;
        Self {
            changes: Arc::new(Semaphore::new((connections / 2).max(1))),
            environments: Mutex::default(),
        }
    }

    pub async fn lock(
        &self,
        db: &PgPool,
        environment: Uuid,
    ) -> Result<LockedEnvironment, sqlx::Error> {
        let turn = {
            let mut environments = self
                .environments
                .lock()
                .unwrap_or_else(PoisonError::into_inner);
            // Nobody holds or awaits those only this map knows.
            environments.retain(|_, turn| Arc::strong_count(turn) > 1);
            environments
                .entry(environment)
                .or_insert_with(|| Arc::new(Semaphore::new(1)))
                .clone()
        };
        let closed = |_| sqlx::Error::PoolClosed;
        let environment_turn = turn.acquire_owned().await.map_err(closed)?;
        let change = self.changes.clone().acquire_owned().await.map_err(closed)?;
        let mut tx = db.begin().await?;
        sqlx::query!(
            "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))",
            environment.to_string(),
        )
        .execute(&mut *tx)
        .await?;
        Ok(LockedEnvironment {
            tx,
            _change: change,
            _environment: environment_turn,
        })
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    #[sqlx::test(migrations = "../../migrations")]
    async fn waiting_changes_leave_connections_to_the_others(db: PgPool) {
        let locks = Arc::new(EnvironmentLocks::new(&db));
        let environment = Uuid::new_v4();
        let changes: Vec<_> = (0..20)
            .map(|_| {
                let (locks, db) = (locks.clone(), db.clone());
                tokio::spawn(async move {
                    let locked = locks.lock(&db, environment).await.expect("lock");
                    sqlx::query("SELECT 1")
                        .execute(&db)
                        .await
                        .expect("second connection");
                    locked.tx.commit().await.expect("commit");
                })
            })
            .collect();
        tokio::time::timeout(Duration::from_secs(20), async {
            for change in changes {
                change.await.expect("change");
            }
        })
        .await
        .expect("no change waits for the others' connections");
    }
}
