use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use disblock_program::ErrorLocation;
use serde_json::{Value, json};
use thiserror::Error;

use crate::crypto::CryptoError;
use crate::plans::{Plan, PlanRequired};

#[derive(Debug, Error)]
pub enum ApiError {
    #[error("you need to sign in")]
    Unauthorized,
    #[error("{0}")]
    Forbidden(String),
    #[error("not found")]
    NotFound,
    #[error("{0}")]
    BadRequest(String),
    #[error("{message}")]
    ProgramError {
        message: String,
        location: Box<ErrorLocation>,
    },
    #[error("{0}")]
    Conflict(String),
    /// The program to save was made from an older version than `latest`.
    #[error("version {latest} was saved in the meantime")]
    VersionConflict { latest: i32 },
    /// `version` is saved, and could not go online.
    #[error("{reason}")]
    NotOnline { version: i32, reason: Box<Self> },
    /// The bot's plan does not allow this; `plan` is the first one that does.
    #[error("{message}")]
    PlanRequired {
        message: String,
        plan: Plan,
        location: Option<Box<ErrorLocation>>,
    },
    #[error("Discord did not answer, try again in a moment")]
    Discord(String),
    #[error("billing is not configured")]
    BillingUnavailable,
    #[error("billing provider did not answer, try again in a moment")]
    BillingProvider(String),
    #[error("internal error")]
    Database(#[from] sqlx::Error),
    #[error("internal error")]
    Crypto(#[from] CryptoError),
}

impl From<PlanRequired> for ApiError {
    fn from(required: PlanRequired) -> Self {
        Self::PlanRequired {
            message: required.message,
            plan: required.plan,
            location: required.location,
        }
    }
}

impl ApiError {
    pub fn status(&self) -> StatusCode {
        match self {
            Self::Unauthorized => StatusCode::UNAUTHORIZED,
            Self::Forbidden(_) => StatusCode::FORBIDDEN,
            Self::NotFound => StatusCode::NOT_FOUND,
            Self::BadRequest(_) | Self::ProgramError { .. } => StatusCode::BAD_REQUEST,
            Self::Conflict(_) | Self::VersionConflict { .. } => StatusCode::CONFLICT,
            Self::NotOnline { reason, .. } => reason.status(),
            Self::PlanRequired { .. } => StatusCode::PAYMENT_REQUIRED,
            Self::Discord(_) | Self::BillingProvider(_) => StatusCode::BAD_GATEWAY,
            Self::BillingUnavailable => StatusCode::SERVICE_UNAVAILABLE,
            Self::Database(_) | Self::Crypto(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    /// Log the cause of the errors whose response does not tell it.
    pub fn log(&self) {
        match self {
            Self::Database(error) => tracing::error!(%error, "database error"),
            Self::Crypto(error) => tracing::error!(%error, "crypto error"),
            Self::Discord(error) => tracing::warn!(%error, "discord error"),
            Self::BillingProvider(error) => tracing::warn!(%error, "billing provider error"),
            Self::NotOnline { reason, .. } => reason.log(),
            _ => {}
        }
    }
}

impl ApiError {
    fn body(&self) -> Value {
        match self {
            Self::ProgramError { message, location } => json!({
                "error": message,
                "location": location,
            }),
            Self::PlanRequired {
                message,
                plan,
                location,
            } => json!({
                "error": message,
                "code": "plan_required",
                "plan": plan,
                "location": location,
            }),
            Self::VersionConflict { latest } => json!({
                "error": self.to_string(),
                "code": "version_conflict",
                "version": latest,
            }),
            // The editor goes on from the version it just saved.
            Self::NotOnline { version, reason } => {
                let mut body = reason.body();
                body["version"] = json!(version);
                body
            }
            _ => json!({ "error": self.to_string() }),
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        self.log();
        (self.status(), Json(self.body())).into_response()
    }
}
