//! What the bot runtime and the HTTP server share: errors, plans, encryption,
//! credits, cost guards, the storage of the Cloud, and the events outgoing webhooks
//! tell.
//!
//! Every crate of the server recompiles when this one changes, so it holds no
//! route and nothing about Discord's gateway.

pub mod credits;
pub mod crypto;
pub mod error;
pub mod events;
pub mod guards;
pub mod plans;
pub mod signals;
pub mod storage;
pub mod suspension;
#[cfg(feature = "test-support")]
pub mod test_support;
