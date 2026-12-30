//! "Made by Disblock" on the Discord profile of Free bots: a line of the
//! application's description, which Discord shows as the bot's bio, and the
//! status of the bots that hold a gateway session. A paid plan removes both.

use disblock_core::plans::Limits;
use twilight_http::Client;

use super::{BotPresence, RuntimeError};

/// The line of the bio. Discord links a bare address there, but shows a
/// Markdown link as it is typed.
const BIO_LINE: &str = "Made by Disblock · https://disblock.org/";

/// The Markdown lines written before, which `BIO_LINE` replaces. None is
/// shorter than it, so the replacement always fits.
const RETIRED_BIO_LINES: [&str; 2] = [
    "Made by [Disblock](https://disblock.org)",
    "Made by [Disblock](https://disblock.org/)",
];

/// A status is plain text: Discord renders no link in it.
const STATUS_TEXT: &str = "Made by Disblock · disblock.org";

/// The longest application description Discord accepts.
const MAX_DESCRIPTION_LEN: usize = 400;

/// The presence a bot shows: the one its owner chose when the plan allows it,
/// else the Disblock credit, which a paid plan replaces with a plain status.
pub(super) fn presence(limits: &Limits, chosen: BotPresence) -> BotPresence {
    if limits.presence {
        chosen
    } else if limits.watermark {
        locked_presence()
    } else {
        BotPresence::default()
    }
}

/// The presence of a Free bot.
fn locked_presence() -> BotPresence {
    BotPresence {
        status: "online".to_owned(),
        activity_type: "custom".to_owned(),
        activity_text: STATUS_TEXT.to_owned(),
    }
}

/// `description` with or without the Disblock line, or `None` when it already
/// is as wanted. The owner's own text is never cut: a description without room
/// for the line stays as it is.
fn revised(description: &str, credited: bool) -> Option<String> {
    let is_retired = |line: &str| RETIRED_BIO_LINES.contains(&line.trim());
    let is_credit = |line: &str| line.trim() == BIO_LINE || is_retired(line);
    if !credited {
        return description.lines().any(is_credit).then(|| {
            let own: Vec<&str> = description
                .lines()
                .filter(|line| !is_credit(line))
                .collect();
            own.join("\n").trim().to_owned()
        });
    }
    if description.lines().any(is_retired) {
        let lines: Vec<&str> = description
            .lines()
            .map(|line| if is_retired(line) { BIO_LINE } else { line })
            .collect();
        return Some(lines.join("\n"));
    }
    if description.contains(BIO_LINE) {
        return None;
    }
    let own = description.trim_end();
    let wanted = if own.is_empty() {
        BIO_LINE.to_owned()
    } else {
        format!("{own}\n\n{BIO_LINE}")
    };
    (wanted.chars().count() <= MAX_DESCRIPTION_LEN).then_some(wanted)
}

/// Write the Disblock line in the bot's bio, or remove it, when `description`,
/// the one Discord has now, is not as wanted.
pub(super) async fn sync_bio(
    http: &Client,
    description: &str,
    credited: bool,
) -> Result<(), RuntimeError> {
    let Some(wanted) = revised(description, credited) else {
        return Ok(());
    };
    http.update_current_user_application()
        .description(&wanted)
        .await
        .map_err(|error| {
            RuntimeError::from_http(
                &error,
                (
                    "Discord refused the bot's description",
                    "Discord a refusé la description du bot",
                ),
            )
        })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use disblock_core::plans::Plan;

    use super::*;

    #[test]
    fn credits_disblock_after_the_owners_bio() {
        assert_eq!(revised("", true).as_deref(), Some(BIO_LINE));
        assert_eq!(
            revised("Moderates the server.\n", true),
            Some(format!("Moderates the server.\n\n{BIO_LINE}"))
        );
    }

    #[test]
    fn credits_disblock_once() {
        let credited = revised("Moderates the server.", true).expect("credited");
        assert_eq!(revised(&credited, true), None);
        assert_eq!(revised(&format!("{credited}\nMore below."), true), None);
    }

    #[test]
    fn never_cuts_the_owners_bio() {
        let line = BIO_LINE.chars().count() + 2;
        let fits = "é".repeat(MAX_DESCRIPTION_LEN - line);
        assert_eq!(
            revised(&fits, true).map(|bio| bio.chars().count()),
            Some(MAX_DESCRIPTION_LEN)
        );
        assert_eq!(revised(&format!("{fits}é"), true), None);
    }

    #[test]
    fn a_paid_plan_gives_the_owners_bio_back() {
        for own in ["", "Moderates the server.", "Line one\n\nLine two"] {
            let credited = revised(own, true).expect("credited");
            assert_eq!(revised(&credited, false).as_deref(), Some(own));
            assert_eq!(revised(own, false), None);
        }
        assert_eq!(
            revised(&format!("Above\n{BIO_LINE}\nBelow"), false).as_deref(),
            Some("Above\nBelow")
        );
    }

    #[test]
    fn replaces_the_markdown_line_in_place() {
        for retired in RETIRED_BIO_LINES {
            assert!(BIO_LINE.chars().count() <= retired.chars().count());
            assert_eq!(revised(retired, true).as_deref(), Some(BIO_LINE));
            let bio = format!("Above\n\n{retired}\nBelow");
            let replaced = revised(&bio, true).expect("replaced");
            assert_eq!(replaced, format!("Above\n\n{BIO_LINE}\nBelow"));
            assert_eq!(revised(&replaced, true), None);
            assert_eq!(revised(&bio, false).as_deref(), Some("Above\n\nBelow"));
        }
    }

    #[test]
    fn only_free_bots_credit_disblock_in_their_status() {
        let shown = |plan: Plan| presence(&plan.limits(), chosen());
        assert_eq!(shown(Plan::Free), locked_presence());
        assert_eq!(shown(Plan::Nano), BotPresence::default());
        assert_eq!(shown(Plan::Starter), chosen());
    }

    fn chosen() -> BotPresence {
        BotPresence {
            activity_type: "playing".to_owned(),
            activity_text: "chess".to_owned(),
            ..BotPresence::default()
        }
    }

    #[test]
    fn the_locked_presence_is_one_discord_accepts() {
        let presence = locked_presence();
        assert_eq!(presence.validated().ok(), Some(presence.clone()));
        let activity = &presence.to_payload().activities[0];
        assert_eq!(activity.state.as_deref(), Some(STATUS_TEXT));
    }
}
