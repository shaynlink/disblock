use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use disblock_program::ErrorLocation;
use serde_json::json;
use thiserror::Error;

use crate::crypto::CryptoError;
use crate::media::StorageError;
use crate::plans::Plan;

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
    #[error("the Cloud is not configured")]
    CloudUnavailable,
    #[error("the image storage did not answer, try again in a moment")]
    Storage(String),
    #[error("internal error")]
    Database(#[from] sqlx::Error),
    #[error("internal error")]
    Crypto(#[from] CryptoError),
}

impl From<StorageError> for ApiError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error.to_string())
    }
}

impl ApiError {
    fn status(&self) -> StatusCode {
        match self {
            Self::Unauthorized => StatusCode::UNAUTHORIZED,
            Self::Forbidden(_) => StatusCode::FORBIDDEN,
            Self::NotFound => StatusCode::NOT_FOUND,
            Self::BadRequest(_) | Self::ProgramError { .. } => StatusCode::BAD_REQUEST,
            Self::Conflict(_) => StatusCode::CONFLICT,
            Self::PlanRequired { .. } => StatusCode::PAYMENT_REQUIRED,
            Self::Discord(_) | Self::BillingProvider(_) | Self::Storage(_) => {
                StatusCode::BAD_GATEWAY
            }
            Self::BillingUnavailable | Self::CloudUnavailable => StatusCode::SERVICE_UNAVAILABLE,
            Self::Database(_) | Self::Crypto(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        match &self {
            Self::Database(error) => tracing::error!(%error, "database error"),
            Self::Crypto(error) => tracing::error!(%error, "crypto error"),
            Self::Discord(error) => tracing::warn!(%error, "discord error"),
            Self::Storage(error) => tracing::warn!(%error, "image storage error"),
            Self::BillingProvider(error) => tracing::warn!(%error, "billing provider error"),
            _ => {}
        }
        let body = match &self {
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
            _ => json!({ "error": self.to_string() }),
        };
        (self.status(), Json(body)).into_response()
    }
}
