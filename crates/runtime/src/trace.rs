//! What a run did, action by action: when each one started, how long it took and whether it
//! failed. Saved with the run, for the bot's analytics page.

use std::borrow::Cow;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

/// The most actions kept of a run. A plan holds fewer; only retries go past it.
pub const MAX_STEPS: usize = 100;

/// Actions that write a line for the bot's owner, in the log of the analytics page.
const LOG_LINES: [&str; 3] = ["debug_log", "trace_branch", "measure_duration"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Step {
    /// The action's `type` in the program.
    pub kind: Cow<'static, str>,
    /// How many of the actions before it hold it.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub depth: u8,
    /// When it started, from the start of the run.
    pub at_ms: u32,
    pub ms: u32,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub failed: bool,
    /// The line it wrote, or what it called. Never holds a secret.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

fn is_zero(depth: &u8) -> bool {
    *depth == 0
}

impl Step {
    #[must_use]
    pub fn is_log_line(&self) -> bool {
        LOG_LINES.contains(&self.kind.as_ref())
    }
}

fn millis(duration: Duration) -> u32 {
    u32::try_from(duration.as_millis()).unwrap_or(u32::MAX)
}

/// The steps of a run being performed. Those of parallel actions interleave, so it is shared.
#[derive(Debug)]
pub(crate) struct Trace {
    started: Instant,
    steps: Mutex<Vec<Step>>,
}

impl Trace {
    pub(crate) fn new(started: Instant) -> Self {
        Self {
            started,
            steps: Mutex::default(),
        }
    }

    pub(crate) fn root(&self) -> Tracer<'_> {
        Tracer {
            trace: self,
            depth: 0,
        }
    }

    pub(crate) fn into_steps(self) -> Vec<Step> {
        self.steps
            .into_inner()
            .unwrap_or_else(PoisonError::into_inner)
    }
}

/// Where the next actions are written: at the top of the run, or inside another action.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Tracer<'a> {
    trace: &'a Trace,
    depth: u8,
}

impl<'a> Tracer<'a> {
    pub(crate) fn start(self, kind: &'static str, detail: Option<String>) -> OpenStep<'a> {
        let started = Instant::now();
        let mut steps = self
            .trace
            .steps
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let index = steps.len();
        if index < MAX_STEPS {
            steps.push(Step {
                kind: Cow::Borrowed(kind),
                depth: self.depth,
                at_ms: millis(started.duration_since(self.trace.started)),
                ms: 0,
                failed: false,
                detail,
            });
        }
        OpenStep {
            tracer: self,
            index,
            started,
            failed: true,
        }
    }
}

/// An action being performed. Dropped before it finished, as when its time ran out, it failed.
#[derive(Debug)]
pub(crate) struct OpenStep<'a> {
    tracer: Tracer<'a>,
    index: usize,
    started: Instant,
    failed: bool,
}

impl<'a> OpenStep<'a> {
    pub(crate) fn inside(&self) -> Tracer<'a> {
        Tracer {
            depth: self.tracer.depth.saturating_add(1),
            ..self.tracer
        }
    }

    pub(crate) fn finish(mut self, succeeded: bool) {
        self.failed = !succeeded;
    }
}

impl Drop for OpenStep<'_> {
    fn drop(&mut self) {
        let mut steps = self
            .tracer
            .trace
            .steps
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if let Some(step) = steps.get_mut(self.index) {
            step.ms = millis(self.started.elapsed());
            step.failed = self.failed;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nests_actions_and_tells_which_failed() {
        let trace = Trace::new(Instant::now());
        let retry = trace.root().start("retry", None);
        retry.inside().start("http_request", None).finish(false);
        retry.inside().start("http_request", None).finish(true);
        retry.finish(true);
        // Its time ran out: the action was dropped, not finished.
        drop(trace.root().start("send_message", None));

        let steps = trace.into_steps();
        let shown: Vec<_> = steps
            .iter()
            .map(|step| (step.kind.as_ref(), step.depth, step.failed))
            .collect();
        assert_eq!(
            shown,
            [
                ("retry", 0, false),
                ("http_request", 1, true),
                ("http_request", 1, false),
                ("send_message", 0, true),
            ]
        );
    }

    #[test]
    fn keeps_a_bounded_number_of_actions() {
        let trace = Trace::new(Instant::now());
        for _ in 0..MAX_STEPS + 5 {
            trace.root().start("reply", None).finish(true);
        }
        let steps = trace.into_steps();
        assert_eq!(steps.len(), MAX_STEPS);
        assert!(steps.iter().all(|step| !step.failed));
    }

    #[test]
    fn saves_only_what_a_step_has() {
        let plain = Step {
            kind: "reply".into(),
            depth: 0,
            at_ms: 3,
            ms: 85,
            failed: false,
            detail: None,
        };
        let json = serde_json::to_value(&plain).expect("json");
        assert_eq!(
            json,
            serde_json::json!({"kind": "reply", "at_ms": 3, "ms": 85})
        );
        assert_eq!(
            serde_json::from_value::<Step>(json).expect("step"),
            plain,
            "the default of what is left out is what it was"
        );
    }
}
