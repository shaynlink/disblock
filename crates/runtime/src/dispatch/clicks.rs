//! The buttons that Disblock answers itself: the two of a confirmation, whose run goes
//! on from the click, and the ones that turn the pages of a list, which run nothing.

use std::sync::atomic::Ordering;

use disblock_program::{
    Bilingual, ButtonStyle, CompiledProgram, MessagePayload, PausedRun, RESERVED_ID_PREFIX,
    RenderedButton, RenderedComponentRow, RenderedEmbed,
};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use twilight_model::application::interaction::Interaction;
use twilight_model::id::Id;
use twilight_model::id::marker::UserMarker;
use uuid::Uuid;

use crate::BotContext;
use crate::pending::{self, Kind};

use super::actions::finish_message;
use super::http_request::truncate_str_chars;
use super::interactions::interaction_target;
use super::notices::Notice;
use super::reply::Reply;
use super::{
    RunCreatedState, RunStart, admit_run, apply_interaction_member_context, plan_with,
    record_failure, run,
};

/// The most characters of an embed's description.
const MAX_PAGE_LEN: usize = 4096;

/// A question whose run waits for the answer.
#[derive(Serialize, Deserialize)]
pub(super) struct Question {
    pub(super) yes_label: String,
    pub(super) no_label: String,
    pub(super) style: ButtonStyle,
    pub(super) run: PausedRun,
    /// What the run created and read before it asked.
    pub(super) created: RunCreatedState,
}

impl Question {
    /// The two buttons, or what is left of them once `answer` is known.
    fn buttons(&self, id: Uuid, answer: Option<Answer>) -> RenderedComponentRow {
        let button = |action, label: &str, style, chosen| RenderedButton::Action {
            id: custom_id(id, action),
            label: Some(label.to_owned()),
            emoji: None,
            style: match answer {
                Some(answer) if answer != chosen => ButtonStyle::Secondary,
                _ => style,
            },
            disabled: answer.is_some(),
        };
        RenderedComponentRow::Buttons(vec![
            button("yes", &self.yes_label, self.style, Answer::Yes),
            button("no", &self.no_label, ButtonStyle::Secondary, Answer::No),
        ])
    }
}

/// A list shown page by page.
#[derive(Serialize, Deserialize)]
pub(super) struct Pages {
    pub(super) title: String,
    pub(super) items: Vec<String>,
    pub(super) per_page: u8,
}

impl Pages {
    fn count(&self) -> usize {
        self.items.len().div_ceil(usize::from(self.per_page)).max(1)
    }

    fn message(&self, id: Uuid, page: usize) -> MessagePayload {
        let last = self.count() - 1;
        let page = page.min(last);
        let per_page = usize::from(self.per_page);
        let items: Vec<&str> = self
            .items
            .iter()
            .skip(page * per_page)
            .take(per_page)
            .map(String::as_str)
            .collect();
        let text = truncate_str_chars(&items.join("\n"), MAX_PAGE_LEN);
        let button = |action: &str, label: String, disabled| RenderedButton::Action {
            id: custom_id(id, action),
            label: Some(label),
            emoji: None,
            style: ButtonStyle::Secondary,
            disabled,
        };
        // The page of a disabled button does not matter, but each button needs its own ID.
        let turn = |label: &str, to: Option<usize>| {
            button(
                &to.map_or_else(|| label.to_owned(), |page| page.to_string()),
                label.to_owned(),
                to.is_none(),
            )
        };
        MessagePayload {
            embeds: vec![RenderedEmbed {
                title: Some(self.title.clone()),
                url: None,
                description: Some(if text.is_empty() {
                    "—".to_owned()
                } else {
                    text
                }),
                color: None,
                author: None,
                footer: None,
                thumbnail_url: None,
                image_url: None,
                fields: Vec::new(),
                timestamp: false,
            }],
            components: if last == 0 {
                Vec::new()
            } else {
                vec![RenderedComponentRow::Buttons(vec![
                    turn("◀", page.checked_sub(1)),
                    button("count", format!("{} / {}", page + 1, last + 1), true),
                    turn("▶", (page < last).then_some(page + 1)),
                ])]
            },
            ..MessagePayload::default()
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Answer {
    Yes,
    No,
    /// The question is closed without an answer.
    Neither,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Action {
    Answer(bool),
    Page(usize),
}

fn custom_id(id: Uuid, action: &str) -> String {
    format!("{RESERVED_ID_PREFIX}{id}:{action}")
}

fn parse_custom_id(custom_id: &str) -> Option<(Uuid, Action)> {
    let (id, action) = custom_id
        .strip_prefix(RESERVED_ID_PREFIX)?
        .split_once(':')?;
    let action = match action {
        "yes" => Action::Answer(true),
        "no" => Action::Answer(false),
        page => Action::Page(page.parse().ok()?),
    };
    Some((id.parse().ok()?, action))
}

/// Send a question, after its run is stored: a fast click must find it.
pub(super) async fn ask(
    bot: &BotContext,
    reply: &mut Reply<'_>,
    user_id: Option<Id<UserMarker>>,
    mut message: MessagePayload,
    ephemeral: bool,
    question: &Question,
) -> Result<(), Bilingual> {
    let user_id = user_id.ok_or_else(|| {
        Bilingual::new(
            "a confirmation needs a person to ask",
            "une confirmation a besoin de quelqu'un à qui la demander",
        )
    })?;
    let id = Uuid::new_v4();
    let kind = Kind::Confirmation;
    pending::store(&bot.db, bot.environment_id, id, user_id, kind, question).await?;
    message.components.push(question.buttons(id, None));
    let sent = reply.send(bot, &message, ephemeral).await;
    if sent.is_err() {
        forget(bot, id).await;
    }
    sent
}

/// Send the first page of a list. The others are stored when there are any.
pub(super) async fn show_pages(
    bot: &BotContext,
    reply: &mut Reply<'_>,
    user_id: Option<Id<UserMarker>>,
    ephemeral: bool,
    pages: &Pages,
) -> Result<(), Bilingual> {
    let user_id = user_id.ok_or_else(|| {
        Bilingual::new(
            "pages need a person to turn them",
            "des pages ont besoin de quelqu'un pour les tourner",
        )
    })?;
    let id = Uuid::new_v4();
    let has_buttons = pages.count() > 1;
    if has_buttons {
        let kind = Kind::Pages;
        pending::store(&bot.db, bot.environment_id, id, user_id, kind, pages).await?;
    }
    let message = pages.message(id, 0);
    let message = finish_message(bot, &message, &RunCreatedState::default());
    let sent = reply.send(bot, &message, ephemeral).await;
    if sent.is_err() && has_buttons {
        forget(bot, id).await;
    }
    sent
}

async fn forget(bot: &BotContext, id: Uuid) {
    if let Err(error) = pending::forget(&bot.db, id).await {
        tracing::warn!(bot = %bot.id, %error, "failed to forget unsent buttons");
    }
}

/// Answer a click on a button whose ID is reserved to Disblock.
pub(super) async fn on_click(
    bot: &BotContext,
    program: &CompiledProgram,
    interaction: &Interaction,
    (user_id, roles): (Id<UserMarker>, &[u64]),
    custom_id: &str,
    mut reply: Reply<'_>,
) {
    let refusal = if bot.held.load(Ordering::Relaxed) {
        Some(Notice::Held)
    } else if bot.over_server_limit.load(Ordering::Relaxed) {
        Some(Notice::ServerLimit)
    } else {
        None
    };
    if refusal.is_some() {
        reply.finish(bot, refusal).await;
        return;
    }
    match parse_custom_id(custom_id) {
        Some((id, Action::Page(page))) => turn_page(bot, id, page, user_id, reply).await,
        Some((id, Action::Answer(confirmed))) => {
            let click = Click {
                id,
                confirmed,
                user_id,
                roles,
                interaction,
            };
            click.answer(bot, program, reply).await;
        }
        None => reply.finish(bot, Some(Notice::Expired)).await,
    }
}

async fn turn_page(
    bot: &BotContext,
    id: Uuid,
    page: usize,
    user_id: Id<UserMarker>,
    mut reply: Reply<'_>,
) {
    let minute = OffsetDateTime::now_utc().unix_timestamp().div_euclid(60);
    if !bot.admit_page_turn(minute) {
        reply.finish(bot, Some(Notice::RateLimit)).await;
        return;
    }
    let notice = match pending::pages::<Pages>(&bot.db, bot.environment_id, id, user_id).await {
        Ok(Some(pages)) => {
            let message = pages.message(id, page);
            let message = finish_message(bot, &message, &RunCreatedState::default());
            match reply.update(bot, &message).await {
                Ok(()) => None,
                Err(error) => {
                    tracing::warn!(bot = %bot.id, %error, "failed to turn a page");
                    Some(Notice::Failure)
                }
            }
        }
        Ok(None) => Some(missing_notice(bot, id).await),
        Err(error) => {
            tracing::error!(bot = %bot.id, %error, "failed to read pages");
            Some(Notice::Failure)
        }
    };
    reply.finish(bot, notice).await;
}

/// Why a click found nothing: somebody else's buttons, or old ones.
async fn missing_notice(bot: &BotContext, id: Uuid) -> Notice {
    match pending::is_waiting(&bot.db, bot.environment_id, id).await {
        Ok(true) => Notice::NotYours,
        Ok(false) => Notice::Expired,
        Err(error) => {
            tracing::error!(bot = %bot.id, %error, "failed to look for pending buttons");
            Notice::Failure
        }
    }
}

/// A click on one of the two buttons of a question.
struct Click<'a> {
    id: Uuid,
    confirmed: bool,
    user_id: Id<UserMarker>,
    roles: &'a [u64],
    interaction: &'a Interaction,
}

impl Click<'_> {
    async fn answer(self, bot: &BotContext, program: &CompiledProgram, mut reply: Reply<'_>) {
        // Refused before the question is taken: the person can click again.
        let minute = match admit_run(bot) {
            Ok(minute) => minute,
            Err(error) => {
                reply.finish(bot, Some(Notice::RateLimit)).await;
                record_failure(
                    bot,
                    self.interaction.guild_id.map(Id::get),
                    "confirmation",
                    error,
                );
                return;
            }
        };
        let taken = pending::take_confirmation::<Question>(
            &bot.db,
            bot.environment_id,
            self.id,
            self.user_id,
        )
        .await;
        let question = match taken {
            Ok(Some(question)) => question,
            Ok(None) => {
                let notice = missing_notice(bot, self.id).await;
                reply.finish(bot, Some(notice)).await;
                return;
            }
            Err(error) => {
                tracing::error!(bot = %bot.id, %error, "failed to take a confirmation");
                reply.finish(bot, Some(Notice::Failure)).await;
                return;
            }
        };

        let resumes = program.can_resume(&question.run);
        let answer = match (resumes, self.confirmed) {
            (false, _) => Answer::Neither,
            (true, true) => Answer::Yes,
            (true, false) => Answer::No,
        };
        // The first response closes the question; what the branch sends comes after.
        let closed = MessagePayload {
            components: vec![question.buttons(self.id, Some(answer))],
            ..MessagePayload::default()
        };
        if let Err(error) = reply.update(bot, &closed).await {
            tracing::warn!(bot = %bot.id, %error, "failed to close a question");
        }
        if !resumes {
            reply.finish(bot, Some(Notice::Changed)).await;
            return;
        }

        let mut context = question.run.context();
        context.roles = self.roles;
        apply_interaction_member_context(&mut context, self.interaction);
        let members = program.members_to_load(&context, None);
        let planned = plan_with(bot, program, &context, &members, minute, |saved, random| {
            program
                .resume(&question.run, self.confirmed, &context, saved, random)
                .into_iter()
                .collect()
        })
        .await;
        match planned {
            Ok(executions) => {
                let Some(execution) = executions.into_iter().next() else {
                    reply.finish(bot, Some(Notice::Changed)).await;
                    return;
                };
                let start = RunStart {
                    created: question.created,
                    webhook: None,
                };
                let target = interaction_target(self.interaction, self.user_id);
                run(bot, program, execution, &context, target, reply, start).await;
            }
            Err(error) => {
                reply.finish(bot, Some(Notice::Failure)).await;
                record_failure(
                    bot,
                    self.interaction.guild_id.map(Id::get),
                    "confirmation",
                    error,
                );
            }
        }
    }
}
