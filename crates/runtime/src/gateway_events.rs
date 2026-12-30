//! Reads the gateway's messages into the events the runtime asks for.

use serde::de::DeserializeSeed as _;
use thiserror::Error;
use tokio_stream::StreamExt as _;
use twilight_gateway::error::ReceiveMessageError;
use twilight_gateway::{EventTypeFlags, Message, Shard, parse};
use twilight_model::gateway::event::{Event, GatewayEventDeserializer};

#[cfg(test)]
mod tests;

/// Twilight models this event but does not recognize its name, so its parser
/// skips it whatever the flags.
const GUILD_STICKERS_UPDATE: &str = "GUILD_STICKERS_UPDATE";

#[derive(Debug, Error)]
pub enum ReadError {
    #[error(transparent)]
    Receive(#[from] ReceiveMessageError),
    #[error("could not read a {GUILD_STICKERS_UPDATE} event: {0}")]
    Stickers(#[from] serde_json::Error),
}

/// The next event of `wanted`, or `None` once the shard is closed for good.
/// Dropping the future loses no event.
pub async fn next_event(
    shard: &mut Shard,
    wanted: EventTypeFlags,
) -> Option<Result<Event, ReadError>> {
    loop {
        let read = match shard.next().await? {
            Ok(message) => read(message, wanted),
            Err(error) => Err(error.into()),
        };
        if let Some(event) = read.transpose() {
            return Some(event);
        }
    }
}

/// The event a message holds, or `None` when it is not one of `wanted`.
fn read(message: Message, wanted: EventTypeFlags) -> Result<Option<Event>, ReadError> {
    let json = match message {
        Message::Close(frame) => return Ok(Some(Event::GatewayClose(frame))),
        Message::Text(json) => json,
    };
    if let Some(stickers) = GatewayEventDeserializer::from_json(&json)
        .filter(|event| event.event_type() == Some(GUILD_STICKERS_UPDATE))
    {
        if !wanted.contains(EventTypeFlags::GUILD_STICKERS_UPDATE) {
            return Ok(None);
        }
        let event = stickers.deserialize(&mut serde_json::Deserializer::from_str(&json))?;
        return Ok(Some(event.into()));
    }
    Ok(parse(json, wanted)?.map(Event::from))
}
