//! Tells the delivery worker there is something to do, so that it sleeps the
//! rest of the time: a query every few seconds would keep the database awake,
//! and billed, day and night.
//!
//! Events are queued from transactions all over the server, so the signals
//! belong to the process. One sent for nothing costs a query, and a lost one
//! waits for the hourly pass.

use std::sync::LazyLock;

use tokio::sync::watch;

/// A delivery was queued. Its transaction may not be committed yet.
pub static QUEUED: Signal = Signal::new();
/// Failed runs were recorded.
pub static RUNS_FAILED: Signal = Signal::new();

pub struct Signal(LazyLock<watch::Sender<()>>);

impl Signal {
    const fn new() -> Self {
        Self(LazyLock::new(watch::Sender::default))
    }

    pub fn send(&self) {
        self.0.send_replace(());
    }

    /// Hears the signals sent from now on.
    pub fn listen(&self) -> watch::Receiver<()> {
        self.0.subscribe()
    }
}
