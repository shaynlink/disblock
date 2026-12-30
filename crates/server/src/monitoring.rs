//! Error reporting and performance tracing. The SDK is a no-op until `SENTRY_DSN`
//! is configured, which keeps local development data on the developer machine.

use sentry::integrations::tracing::{ErrorLayer, LogLayer, SpanLayer};
use tracing_subscriber::EnvFilter;
use tracing_subscriber::Layer as _;
use tracing_subscriber::filter::LevelFilter;
use tracing_subscriber::layer::SubscriberExt as _;
use tracing_subscriber::util::SubscriberInitExt as _;

use crate::config::SentryConfig;

pub fn init(config: Option<&SentryConfig>) -> Option<sentry::ClientInitGuard> {
    config.map(|config| {
        let options = sentry::ClientOptions::new()
            .dsn(&config.dsn)
            .environment(config.environment.clone())
            .maybe_release(config.release.clone())
            // Production defaults to 10%; deployments may lower or raise this
            // deliberately with SENTRY_TRACES_SAMPLE_RATE.
            .traces_sample_rate(config.traces_sample_rate)
            // No `attach_stacktrace`: on a logged error it only shows the SDK's own frames,
            // the same for all, and Sentry then groups unrelated errors into one issue. The
            // tracing layer already names the file and line, and panics keep their stack.
            .send_default_pii(false);
        sentry::init(options)
    })
}

/// The MCP library reports each request as a connection that opens and closes,
/// with the client's details, and each method it does not offer as a warning.
/// usvg warns each time an image shows an emoji, as no text font has them.
/// `RUST_LOG` may still name either to see them.
const QUIET_LIBRARIES: &str = "rmcp=error,usvg=error";

pub fn init_tracing() {
    let level = std::env::var("RUST_LOG").unwrap_or_default();
    let filter = log_filter(&level).unwrap_or_else(|_| EnvFilter::new(directives("info")));
    tracing_subscriber::registry()
        .with(filter)
        .with(tracing_subscriber::fmt::layer())
        // Never ship debug spans or error events: they can contain user-provided
        // Discord content and would also consume the error budget too quickly.
        .with(SpanLayer::new().with_filter(LevelFilter::INFO))
        .with(ErrorLayer::new().with_filter(LevelFilter::ERROR))
        // INFO and above, linked to the active trace, as Sentry structured logs.
        .with(
            LogLayer::new()
                .enable_span_attributes()
                .with_filter(LevelFilter::INFO),
        )
        .init();
}

/// The later directive for a target replaces the earlier one.
fn directives(level: &str) -> String {
    format!("{QUIET_LIBRARIES},{level}")
}

fn log_filter(level: &str) -> Result<EnvFilter, tracing_subscriber::filter::ParseError> {
    let level = match level.trim() {
        "" => "info",
        level => level,
    };
    EnvFilter::try_new(directives(level))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn libraries_stay_quiet_unless_asked() {
        for (level, expected) in [
            ("", "usvg=error,rmcp=error,info"),
            ("info", "usvg=error,rmcp=error,info"),
            ("info,rmcp=debug", "usvg=error,rmcp=debug,info"),
        ] {
            let filter = log_filter(level).expect("valid filter");
            assert_eq!(filter.to_string(), expected, "{level}");
        }
        assert!(log_filter("disblock_server=loud").is_err());
    }
}
