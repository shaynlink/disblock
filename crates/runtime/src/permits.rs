//! Bounds on the handlers that run at once.
//!
//! Every gateway event and HTTP interaction runs in its own task, and most
//! handlers reach the database, whose pool the API shares. A handler waits
//! for a permit of its bot, then for a global one: one busy bot queues behind
//! itself, and all bots together never run more handlers than the process
//! can serve. Waiting happens inside the handler's task, so a shard keeps
//! reading Discord's events and heartbeats meanwhile.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

use tokio::sync::{OwnedSemaphorePermit, Semaphore};
use uuid::Uuid;

/// Handlers running at once across every bot.
pub const GLOBAL_HANDLERS: usize = 128;
/// Handlers running at once for one bot, all its environments together.
pub const HANDLERS_PER_BOT: usize = 16;

pub struct EventPermits {
    global: Arc<Semaphore>,
    per_bot: Mutex<HashMap<Uuid, Arc<Semaphore>>>,
    handlers_per_bot: usize,
}

/// Held for as long as a handler runs.
pub struct EventPermit {
    _bot: OwnedSemaphorePermit,
    _global: OwnedSemaphorePermit,
}

impl EventPermits {
    #[must_use]
    pub fn new(global_handlers: usize, handlers_per_bot: usize) -> Self {
        Self {
            global: Arc::new(Semaphore::new(global_handlers)),
            per_bot: Mutex::new(HashMap::new()),
            handlers_per_bot,
        }
    }

    pub async fn acquire(&self, bot_id: Uuid) -> EventPermit {
        let bot = Arc::clone(
            self.per_bot
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .entry(bot_id)
                .or_insert_with(|| Arc::new(Semaphore::new(self.handlers_per_bot))),
        );
        EventPermit {
            _bot: bot
                .acquire_owned()
                .await
                .expect("a bot's handler semaphore is never closed"),
            _global: Arc::clone(&self.global)
                .acquire_owned()
                .await
                .expect("the global handler semaphore is never closed"),
        }
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    #[tokio::test]
    async fn a_busy_bot_waits_without_blocking_the_others() {
        let permits = EventPermits::new(2, 1);
        let busy = Uuid::new_v4();
        let held = permits.acquire(busy).await;

        let waiting = tokio::time::timeout(Duration::from_millis(20), permits.acquire(busy)).await;
        assert!(waiting.is_err(), "a bot runs one handler at a time here");
        let other =
            tokio::time::timeout(Duration::from_millis(20), permits.acquire(Uuid::new_v4()))
                .await
                .expect("another bot still runs");

        // Both global permits are now held: a third bot waits for one.
        let third = Uuid::new_v4();
        assert!(
            tokio::time::timeout(Duration::from_millis(20), permits.acquire(third))
                .await
                .is_err()
        );
        drop(held);
        drop(other);
        tokio::time::timeout(Duration::from_millis(20), permits.acquire(third))
            .await
            .expect("permits return when handlers end");
    }
}
