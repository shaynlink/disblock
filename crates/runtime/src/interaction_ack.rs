//! Hands the first response of a webhook interaction back to the HTTP route.
//!
//! Discord expects the first response of an outgoing-interaction webhook in
//! the body of its HTTP request, within 3 seconds. The program runs in its own
//! task. Right before it sends its first response (a reply, an update, a modal
//! or a defer), it claims the channel; the response then goes back to the
//! route. When the program has not claimed it in time, the route answers with
//! the fallback defer itself, and the program continues with
//! `update_response` and follow-ups. Both sides decide under the same lock, so
//! exactly one first response reaches Discord.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use tokio::sync::oneshot;
use twilight_model::channel::message::MessageFlags;
use twilight_model::http::interaction::{
    InteractionResponse, InteractionResponseData, InteractionResponseType,
};

/// How long the route waits for the program's first response: Discord allows
/// 3 seconds, the rest is left for the network.
pub const ACK_TIMEOUT: Duration = Duration::from_millis(2500);

/// The acknowledgement Discord receives when the program is too slow.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DeferKind {
    /// "Thinking…": the first reply edits it.
    Message { ephemeral: bool },
    /// Silent component acknowledgement: the first update edits the clicked message.
    Update,
}

impl DeferKind {
    #[must_use]
    pub fn response(self) -> InteractionResponse {
        match self {
            Self::Message { ephemeral } => InteractionResponse {
                kind: InteractionResponseType::DeferredChannelMessageWithSource,
                data: ephemeral.then(|| InteractionResponseData {
                    flags: Some(MessageFlags::EPHEMERAL),
                    ..InteractionResponseData::default()
                }),
            },
            Self::Update => InteractionResponse {
                kind: InteractionResponseType::DeferredUpdateMessage,
                data: None,
            },
        }
    }
}

enum Slot {
    Waiting {
        tx: oneshot::Sender<InteractionResponse>,
        fallback: DeferKind,
    },
    /// The program is sending its first response right now.
    Claimed,
    /// The route answered with this defer.
    TimedOut(DeferKind),
    /// The program ended without responding.
    Closed,
}

fn lock(slot: &Mutex<Slot>) -> MutexGuard<'_, Slot> {
    slot.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The program task's end of the channel.
pub struct InteractionAck {
    slot: Arc<Mutex<Slot>>,
}

/// The right to send the first response, taken with [`InteractionAck::claim`].
pub struct FirstResponse {
    tx: oneshot::Sender<InteractionResponse>,
}

/// The HTTP route's end of the channel.
pub struct AckReceiver {
    slot: Arc<Mutex<Slot>>,
    rx: oneshot::Receiver<InteractionResponse>,
    unanswered: InteractionResponse,
}

/// Open a channel for one interaction. `fallback` is the defer sent if the
/// program is too slow; `unanswered` is sent if it ends without responding.
#[must_use]
pub fn channel(
    fallback: DeferKind,
    unanswered: InteractionResponse,
) -> (InteractionAck, AckReceiver) {
    let (tx, rx) = oneshot::channel();
    let slot = Arc::new(Mutex::new(Slot::Waiting { tx, fallback }));
    (
        InteractionAck {
            slot: Arc::clone(&slot),
        },
        AckReceiver {
            slot,
            rx,
            unanswered,
        },
    )
}

impl InteractionAck {
    /// Choose the defer the route sends if it times out, once the program's
    /// effects are known.
    pub fn set_fallback(&self, kind: DeferKind) {
        if let Slot::Waiting { fallback, .. } = &mut *lock(&self.slot) {
            *fallback = kind;
        }
    }

    /// Take the right to send the first response. `Err` carries the defer the
    /// route already sent because the program was too slow.
    pub fn claim(self) -> Result<FirstResponse, DeferKind> {
        let mut slot = lock(&self.slot);
        match std::mem::replace(&mut *slot, Slot::Claimed) {
            Slot::Waiting { tx, .. } => Ok(FirstResponse { tx }),
            Slot::TimedOut(kind) => {
                *slot = Slot::TimedOut(kind);
                Err(kind)
            }
            other @ (Slot::Claimed | Slot::Closed) => {
                *slot = other;
                unreachable!("an interaction acknowledgement is claimed once")
            }
        }
    }
}

impl Drop for InteractionAck {
    /// A program that ends without responding closes the channel, so the route
    /// answers at once instead of waiting for its timeout.
    fn drop(&mut self) {
        let mut slot = lock(&self.slot);
        if matches!(*slot, Slot::Waiting { .. }) {
            *slot = Slot::Closed;
        }
    }
}

impl FirstResponse {
    pub fn send(self, response: InteractionResponse) {
        // A closed receiver means Discord dropped the request: nobody is left
        // to answer.
        if self.tx.send(response).is_err() {
            tracing::debug!("interaction request closed before its first response");
        }
    }
}

impl AckReceiver {
    /// Wait for the program's first response, at most `timeout` unless the
    /// program is already sending it.
    pub async fn response(mut self, timeout: Duration) -> InteractionResponse {
        match tokio::time::timeout(timeout, &mut self.rx).await {
            Ok(Ok(response)) => return response,
            Ok(Err(_)) => return self.unanswered,
            Err(_) => {}
        }
        {
            let mut slot = lock(&self.slot);
            match std::mem::replace(&mut *slot, Slot::Closed) {
                Slot::Waiting { fallback, .. } => {
                    *slot = Slot::TimedOut(fallback);
                    return fallback.response();
                }
                Slot::TimedOut(kind) => {
                    *slot = Slot::TimedOut(kind);
                    return kind.response();
                }
                Slot::Claimed => *slot = Slot::Claimed,
                Slot::Closed => {}
            }
        }
        // Claimed: the response is built and sent without awaiting anything.
        self.rx.await.unwrap_or(self.unanswered)
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use twilight_model::channel::message::MessageFlags;
    use twilight_model::http::interaction::{
        InteractionResponse, InteractionResponseData, InteractionResponseType,
    };

    use super::{DeferKind, channel};

    fn message(content: &str) -> InteractionResponse {
        InteractionResponse {
            kind: InteractionResponseType::ChannelMessageWithSource,
            data: Some(InteractionResponseData {
                content: Some(content.to_owned()),
                ..InteractionResponseData::default()
            }),
        }
    }

    fn content(response: &InteractionResponse) -> Option<&str> {
        response.data.as_ref()?.content.as_deref()
    }

    #[tokio::test]
    async fn returns_the_first_response_sent_in_time() {
        let (ack, receiver) = channel(DeferKind::Update, message("unanswered"));
        tokio::spawn(async move {
            let Ok(first) = ack.claim() else {
                panic!("claimed in time");
            };
            first.send(message("hello"));
        });
        let response = receiver.response(Duration::from_secs(5)).await;
        assert_eq!(content(&response), Some("hello"));
    }

    #[tokio::test]
    async fn defers_with_the_fallback_when_the_program_is_too_slow() {
        let (ack, receiver) = channel(
            DeferKind::Message { ephemeral: false },
            message("unanswered"),
        );
        ack.set_fallback(DeferKind::Message { ephemeral: true });
        let response = receiver.response(Duration::from_millis(10)).await;
        assert_eq!(
            response.kind,
            InteractionResponseType::DeferredChannelMessageWithSource
        );
        assert_eq!(
            response.data.and_then(|data| data.flags),
            Some(MessageFlags::EPHEMERAL)
        );
        assert_eq!(
            ack.claim().err(),
            Some(DeferKind::Message { ephemeral: true })
        );
    }

    #[tokio::test]
    async fn waits_for_a_claimed_response_past_the_timeout() {
        let (ack, receiver) = channel(DeferKind::Update, message("unanswered"));
        let Ok(first) = ack.claim() else {
            panic!("claimed in time");
        };
        let route = tokio::spawn(receiver.response(Duration::from_millis(10)));
        tokio::time::sleep(Duration::from_millis(50)).await;
        first.send(message("claimed"));
        let response = route.await.expect("route task");
        assert_eq!(content(&response), Some("claimed"));
    }

    #[tokio::test]
    async fn answers_at_once_when_the_program_ends_silently() {
        let (ack, receiver) = channel(DeferKind::Update, message("unanswered"));
        drop(ack);
        let response = tokio::time::timeout(
            Duration::from_secs(1),
            receiver.response(Duration::from_secs(60)),
        )
        .await
        .expect("no wait for the timeout");
        assert_eq!(content(&response), Some("unanswered"));
    }

    #[test]
    fn update_defer_has_no_data() {
        let response = DeferKind::Update.response();
        assert_eq!(
            response.kind,
            InteractionResponseType::DeferredUpdateMessage
        );
        assert!(response.data.is_none());
    }
}
