//! Why Disblock holds a bot, as its row, its owner and its webhooks tell it.

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

/// Why a bot is suspended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SuspensionReason {
    /// It ran over its per-minute limit for too many minutes in a row.
    RateLimit,
    /// An admin suspended it.
    Admin,
}

impl SuspensionReason {
    /// The value stored in `bots.suspension_reason`.
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::RateLimit => "rate_limit",
            Self::Admin => "admin",
        }
    }

    pub(crate) fn parse(value: &str) -> Option<Self> {
        match value {
            "rate_limit" => Some(Self::RateLimit),
            "admin" => Some(Self::Admin),
            _ => None,
        }
    }
}

/// A bot's suspension, as its owner and admins see it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Suspension {
    pub reason: SuspensionReason,
    #[serde(with = "time::serde::rfc3339")]
    pub at: OffsetDateTime,
    /// An admin's message to the owner.
    pub note: Option<String>,
}

impl Suspension {
    /// Read from a bot row's `suspended_at`, `suspension_reason` and
    /// `suspension_note`.
    #[must_use]
    pub fn from_columns(
        at: Option<OffsetDateTime>,
        reason: Option<&str>,
        note: Option<String>,
    ) -> Option<Self> {
        Some(Self {
            reason: reason
                .and_then(SuspensionReason::parse)
                .unwrap_or(SuspensionReason::Admin),
            at: at?,
            note,
        })
    }
}
