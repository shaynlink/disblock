use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use disblock_program::{Bilingual, ErrorLocation, French};
use serde_json::json;
use thiserror::Error;

use crate::crypto::CryptoError;
use crate::plans::Plan;

#[derive(Debug, Error)]
pub enum ApiError {
    #[error("you need to sign in")]
    Unauthorized,
    #[error("{0}")]
    Forbidden(Bilingual),
    #[error("not found")]
    NotFound,
    #[error("{0}")]
    BadRequest(Bilingual),
    #[error("{message}")]
    ProgramError {
        message: Bilingual,
        location: Box<ErrorLocation>,
    },
    #[error("{0}")]
    Conflict(Bilingual),
    /// The bot's plan does not allow this; `plan` is the first one that does.
    #[error("{message}")]
    PlanRequired {
        message: Bilingual,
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

impl ApiError {
    fn status(&self) -> StatusCode {
        match self {
            Self::Unauthorized => StatusCode::UNAUTHORIZED,
            Self::Forbidden(_) => StatusCode::FORBIDDEN,
            Self::NotFound => StatusCode::NOT_FOUND,
            Self::BadRequest(_) | Self::ProgramError { .. } => StatusCode::BAD_REQUEST,
            Self::Conflict(_) => StatusCode::CONFLICT,
            Self::PlanRequired { .. } => StatusCode::PAYMENT_REQUIRED,
            Self::Discord(_) | Self::BillingProvider(_) => StatusCode::BAD_GATEWAY,
            Self::BillingUnavailable => StatusCode::SERVICE_UNAVAILABLE,
            Self::Database(_) | Self::Crypto(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }
}

impl French for ApiError {
    fn french(&self) -> String {
        match self {
            Self::Unauthorized => "vous devez vous connecter".to_owned(),
            Self::NotFound => "introuvable".to_owned(),
            Self::Forbidden(message)
            | Self::BadRequest(message)
            | Self::Conflict(message)
            | Self::ProgramError { message, .. }
            | Self::PlanRequired { message, .. } => message.fr.clone(),
            Self::Discord(_) => "Discord n'a pas répondu, réessayez dans un instant".to_owned(),
            Self::BillingUnavailable => "la facturation n'est pas configurée".to_owned(),
            Self::BillingProvider(_) => {
                "le service de paiement n'a pas répondu, réessayez dans un instant".to_owned()
            }
            Self::Database(_) | Self::Crypto(_) => "erreur interne".to_owned(),
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        match &self {
            Self::Database(error) => tracing::error!(%error, "database error"),
            Self::Crypto(error) => tracing::error!(%error, "crypto error"),
            Self::Discord(error) => tracing::warn!(%error, "discord error"),
            Self::BillingProvider(error) => tracing::warn!(%error, "billing provider error"),
            _ => {}
        }
        let mut body = json!({ "error": self.to_string(), "error_fr": self.french() });
        match &self {
            Self::ProgramError { location, .. } => body["location"] = json!(location),
            Self::PlanRequired { plan, location, .. } => {
                body["code"] = json!("plan_required");
                body["plan"] = json!(plan);
                body["location"] = json!(location);
            }
            _ => {}
        }
        (self.status(), Json(body)).into_response()
    }
}

#[cfg(test)]
mod tests {
    use axum::body::to_bytes;

    use super::*;

    async fn body(error: ApiError) -> serde_json::Value {
        let response = error.into_response();
        let bytes = to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("body");
        serde_json::from_slice(&bytes).expect("json")
    }

    #[tokio::test]
    async fn an_error_is_sent_in_both_languages() {
        assert_eq!(
            body(ApiError::NotFound).await,
            json!({ "error": "not found", "error_fr": "introuvable" })
        );
        assert_eq!(
            body(ApiError::PlanRequired {
                message: Bilingual::new("needs Pro", "demande Pro"),
                plan: Plan::Pro,
                location: None,
            })
            .await,
            json!({
                "error": "needs Pro",
                "error_fr": "demande Pro",
                "code": "plan_required",
                "plan": Plan::Pro,
                "location": null,
            })
        );
    }
}
