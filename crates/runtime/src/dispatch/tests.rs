use std::collections::BTreeSet;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use disblock_program::{
    AttachmentContent, ButtonStyle, ChannelFilter, EmojiRef, EntitySelectKind, HttpMethod,
    MessagePayload, RenderedAttachment, RenderedButton, RenderedComponentRow, RenderedEmbed,
    RenderedEmbedAuthor, RenderedEmbedField, RenderedEmbedFooter, RenderedImage,
    RenderedModalInput, RenderedPoll, RenderedPollAnswer, RenderedSelectOption, TextInputStyle,
    WATERMARK_TEXT, apply_watermark,
};
use twilight_http::request::TryIntoRequest as _;
use twilight_model::application::interaction::modal::{
    ModalInteractionActionRow, ModalInteractionComponent, ModalInteractionLabel,
    ModalInteractionTextInput,
};
use twilight_model::channel::message::component::Component;
use twilight_model::channel::message::component::TextInputStyle as TwilightTextInputStyle;
use twilight_model::http::interaction::InteractionResponseType;
use twilight_model::util::ImageHash;
use twilight_util::builder::interaction_response::ModalBuilder;

use super::http_request::{is_sensitive_http_header, replace_created_placeholders};
use super::interactions::extract_modal_fields;
use super::payloads::{MessageFiles, RichMessage, build_modal_components, build_poll, build_rich};
use super::reply::{FirstResponsePlan, first_response_plan};
use super::secrets::{SecretResolver, is_secret_name, secret_names_for_effects};
use super::*;
use crate::pictures::Pictures;
use disblock_core::storage::media_key;
use disblock_core::test_support;

fn user(avatar: Option<ImageHash>) -> User {
    User {
        accent_color: None,
        avatar,
        avatar_decoration: None,
        avatar_decoration_data: None,
        banner: None,
        bot: false,
        discriminator: 0,
        email: None,
        flags: None,
        global_name: None,
        id: Id::new(4_194_304),
        locale: None,
        mfa_enabled: None,
        name: "ada".to_owned(),
        premium_type: None,
        primary_guild: None,
        public_flags: None,
        system: None,
        verified: None,
    }
}

fn reply(ephemeral: bool) -> Effect {
    Effect::Reply {
        message: MessagePayload::default(),
        ephemeral,
    }
}

#[test]
fn builds_custom_and_default_user_avatar_urls() {
    let avatar = ImageHash::parse(b"0123456789abcdef0123456789abcdef").expect("valid hash");
    assert_eq!(
        user_avatar_url(&user(Some(avatar))),
        "https://cdn.discordapp.com/avatars/4194304/0123456789abcdef0123456789abcdef.png?size=1024"
    );
    assert_eq!(
        user_avatar_url(&user(None)),
        "https://cdn.discordapp.com/embed/avatars/1.png"
    );
}

#[test]
fn answers_an_ephemeral_first_reply_immediately() {
    let plan = first_response_plan(&[reply(true)], false);
    assert_eq!(
        plan,
        FirstResponsePlan {
            immediate: true,
            fallback: DeferKind::Message { ephemeral: true },
        }
    );
}

#[test]
fn formats_modern_and_legacy_user_tags() {
    let modern = user(None);
    assert_eq!(user_tag(&modern), "ada");

    let mut legacy = user(None);
    legacy.discriminator = 42;
    assert_eq!(user_tag(&legacy), "ada#0042");
}

#[test]
fn defers_a_first_reply_with_files() {
    let reply = Effect::Reply {
        message: MessagePayload {
            attachments: vec![RenderedAttachment {
                filename: "log.txt".to_owned(),
                content: AttachmentContent::Text("log".to_owned()),
            }],
            ..MessagePayload::default()
        },
        ephemeral: true,
    };
    assert_eq!(
        first_response_plan(&[reply], false),
        FirstResponsePlan {
            immediate: false,
            fallback: DeferKind::Message { ephemeral: true },
        }
    );
}

#[test]
fn opens_a_first_modal_immediately() {
    let modal = Effect::ShowModal {
        id: "form".to_owned(),
        title: "Form".to_owned(),
        inputs: Vec::new(),
    };
    assert!(first_response_plan(&[modal], false).immediate);
}

#[test]
fn defers_a_wait_with_the_first_reply_visibility() {
    let effects = [Effect::Wait { seconds: 2 }, reply(true)];
    let plan = first_response_plan(&effects, false);
    assert!(!plan.immediate);
    let response = plan.fallback.response();
    assert_eq!(
        response.kind,
        InteractionResponseType::DeferredChannelMessageWithSource
    );
    assert_eq!(
        response.data.and_then(|data| data.flags),
        Some(MessageFlags::EPHEMERAL)
    );

    let public = first_response_plan(&[Effect::Wait { seconds: 2 }, reply(false)], false);
    assert_eq!(public.fallback, DeferKind::Message { ephemeral: false });
}

#[test]
fn defers_a_component_wait_as_a_silent_update() {
    let plan = first_response_plan(&[Effect::Wait { seconds: 2 }], true);
    assert_eq!(
        plan,
        FirstResponsePlan {
            immediate: false,
            fallback: DeferKind::Update,
        }
    );
}

/// The files of a message that shows no image of a Cloud.
pub(super) async fn files_of(payload: &MessagePayload) -> MessageFiles {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let db = sqlx::postgres::PgPoolOptions::new()
        .connect_lazy("postgres://localhost/unused")
        .expect("a pool");
    let pictures = Pictures::new(reqwest::Client::new(), db, None);
    MessageFiles::build(&pictures, uuid::Uuid::nil(), payload)
        .await
        .expect("files")
}

#[tokio::test]
async fn watermarked_embeds_stay_valid_for_discord() {
    let mut payload = MessagePayload {
        embeds: vec![RenderedEmbed {
            description: Some("d".repeat(4000)),
            ..RenderedEmbed::default()
        }],
        ..MessagePayload::default()
    };
    apply_watermark(
        &mut payload.embeds,
        Some("https://disblock.org/disblock-icon.png"),
    );

    let embeds = build_rich(&payload, &MessageFiles::default())
        .expect("valid watermarked embed")
        .embeds;
    let footer = embeds[0].footer.as_ref().expect("footer");
    assert_eq!(footer.text, WATERMARK_TEXT);
    assert_eq!(
        footer.icon_url.as_deref(),
        Some("https://disblock.org/disblock-icon.png")
    );
    twilight_http::Client::new(String::new())
        .create_message(Id::new(1))
        .embeds(&embeds)
        .try_into_request()
        .expect("Discord accepts the watermarked message");
}

#[tokio::test]
async fn builds_valid_discord_embeds_and_components() {
    let payload = MessagePayload {
        content: Some("Hello!".to_owned()),
        embeds: vec![RenderedEmbed {
            title: Some("Welcome".to_owned()),
            url: Some("https://example.com".to_owned()),
            description: Some("Pick a role below.".to_owned()),
            color: Some(0x0058_65F2),
            author: Some(RenderedEmbedAuthor {
                name: "Bot".to_owned(),
                url: Some("https://example.com".to_owned()),
                icon_url: Some("https://example.com/a.png".to_owned()),
            }),
            footer: Some(RenderedEmbedFooter {
                text: "Footer".to_owned(),
                icon_url: Some("https://example.com/f.png".to_owned()),
            }),
            thumbnail_url: Some("https://example.com/t.png".to_owned()),
            image_url: Some("https://example.com/i.png".to_owned()),
            fields: vec![RenderedEmbedField {
                name: "Members".to_owned(),
                value: "42".to_owned(),
                inline: true,
            }],
            timestamp: true,
        }],
        components: vec![
            RenderedComponentRow::Buttons(vec![
                RenderedButton::Action {
                    id: "verify".to_owned(),
                    label: Some("Verify".to_owned()),
                    emoji: Some(EmojiRef::Unicode("✅".to_owned())),
                    style: ButtonStyle::Success,
                    disabled: false,
                },
                RenderedButton::Link {
                    url: "https://example.com".to_owned(),
                    label: Some("Docs".to_owned()),
                    emoji: None,
                    disabled: false,
                },
            ]),
            RenderedComponentRow::SelectMenu {
                id: "role".to_owned(),
                placeholder: Some("Choose...".to_owned()),
                min_values: 1,
                max_values: 1,
                disabled: false,
                options: vec![RenderedSelectOption {
                    label: "Updates".to_owned(),
                    value: "updates".to_owned(),
                    description: Some("Get pinged".to_owned()),
                    emoji: Some(EmojiRef::Custom {
                        name: "bell".to_owned(),
                        id: 123_456_789_012_345_678,
                        animated: true,
                    }),
                    default: false,
                }],
            },
            RenderedComponentRow::EntitySelectMenu {
                id: "pick_channel".to_owned(),
                kind: EntitySelectKind::Channel,
                placeholder: Some("Pick a text channel".to_owned()),
                min_values: 1,
                max_values: 2,
                disabled: false,
                channel_types: vec![ChannelFilter::Text],
            },
        ],
        poll: Some(RenderedPoll {
            question: "Favorite color?".to_owned(),
            answers: vec![
                RenderedPollAnswer {
                    text: "Blue".to_owned(),
                    emoji: Some(EmojiRef::Unicode("🔵".to_owned())),
                },
                RenderedPollAnswer {
                    text: "Green".to_owned(),
                    emoji: None,
                },
            ],
            duration_hours: 24,
            allow_multiselect: false,
        }),
        attachments: vec![RenderedAttachment {
            filename: "summary.txt".to_owned(),
            content: AttachmentContent::Text("Hello attachment".to_owned()),
        }],
        layout: false,
    };

    let files = files_of(&payload).await;
    let RichMessage {
        embeds, components, ..
    } = build_rich(&payload, &files).expect("valid rich payload");
    let poll = build_poll(payload.poll.as_ref().unwrap());
    assert_eq!(embeds.len(), 1);
    assert!(embeds[0].timestamp.is_some());
    assert_eq!(components.len(), 3);

    let client = twilight_http::Client::new(String::new());
    client
        .create_message(Id::new(1))
        .content("Hello!")
        .embeds(&embeds)
        .components(&components)
        .poll(&poll)
        .attachments(&files.attachments)
        .try_into_request()
        .expect("twilight accepts built embeds, components, poll, and attachments");
}

#[test]
fn builds_valid_modals_and_extracts_modal_fields() {
    let components = build_modal_components(&[RenderedModalInput {
        id: "reason".to_owned(),
        label: "Reason".to_owned(),
        style: TextInputStyle::Paragraph,
        placeholder: Some("Write here".to_owned()),
        required: true,
        min_length: Some(3),
        max_length: Some(200),
        value: None,
    }]);
    let [Component::Label(label)] = components.as_slice() else {
        panic!("each modal field is a single Label: {components:?}");
    };
    assert_eq!(label.label, "Reason");
    let Component::TextInput(input) = label.component.as_ref() else {
        panic!("the Label wraps the text input: {label:?}");
    };
    assert_eq!(input.custom_id, "reason");
    assert_eq!(input.style, TwilightTextInputStyle::Paragraph);
    let modal = ModalBuilder::new("warn_modal", "Warn member", components).build();
    assert_eq!(modal.kind, InteractionResponseType::Modal);

    let extracted = extract_modal_fields(&[
        ModalInteractionComponent::ActionRow(ModalInteractionActionRow {
            id: 1,
            components: vec![ModalInteractionComponent::TextInput(
                ModalInteractionTextInput {
                    custom_id: "reason".to_owned(),
                    id: 2,
                    value: "Spamming".to_owned(),
                },
            )],
        }),
        ModalInteractionComponent::Label(ModalInteractionLabel {
            id: 3,
            component: Box::new(ModalInteractionComponent::TextInput(
                ModalInteractionTextInput {
                    custom_id: "notes".to_owned(),
                    id: 4,
                    value: "Second warning".to_owned(),
                },
            )),
        }),
    ]);
    assert_eq!(
        extracted,
        vec![
            ("reason".to_owned(), "Spamming".to_owned()),
            ("notes".to_owned(), "Second warning".to_owned()),
        ]
    );
}

#[test]
fn expands_http_placeholders_and_json_paths() {
    assert!(is_sensitive_http_header("Set-Cookie"));
    assert!(is_sensitive_http_header("authorization"));
    assert!(!is_sensitive_http_header("ETag"));
    let created = RunCreatedState {
        http_response: Some(HttpResponseState {
            status: 200,
            ok: true,
            body: "{\"user\":{\"name\":\"Ada\"},\"items\":[{\"score\":42}]}".to_owned(),
            json: Some(serde_json::json!({
                "user": {"name": "Ada"},
                "items": [{"score": 42}],
                "enabled": true,
                "empty": null
            })),
            headers: vec![("etag".to_owned(), "W/\"abc123\"".to_owned())],
        }),
        ..RunCreatedState::default()
    };

    let rendered = replace_created_placeholders(
        "status={http.status} ok={http.ok} who={http.json.user.name} score={http.json.items.0.score} etag={http.header.ETag} cookie={http.header.Set-Cookie} missing={http.json.missing} raw={http.body}",
        &created,
    );
    assert_eq!(
        rendered,
        "status=200 ok=true who=Ada score=42 etag=W/\"abc123\" cookie= missing= raw={\"user\":{\"name\":\"Ada\"},\"items\":[{\"score\":42}]}"
    );
}

#[test]
fn expands_created_expression_placeholders() {
    let created = RunCreatedState {
        emoji: Some(Id::new(123_456_789_012_345_678)),
        sticker: Some(Id::new(222_222_222_222_222_222)),
        ..RunCreatedState::default()
    };
    assert_eq!(
        replace_created_placeholders(
            "emoji={created.emoji.id} sticker={created.sticker.id}",
            &created,
        ),
        "emoji=123456789012345678 sticker=222222222222222222"
    );
}

#[test]
fn resolves_http_secrets_only_at_dispatch_and_redacts_diagnostics() {
    let secrets = SecretResolver {
        values: BTreeMap::from([("weather_api".to_owned(), "never-log-this".to_owned())]),
    };
    assert_eq!(
        secrets
            .render("Bearer {secret:weather_api}")
            .expect("secret resolves"),
        "Bearer never-log-this"
    );
    assert!(secrets.render("{secret:missing}").is_err());
    assert_eq!(
        secrets.redact(&Bilingual::new(
            "request rejected: never-log-this {secret:weather_api}",
            "requête refusée : never-log-this {secret:weather_api}",
        )),
        Bilingual::new(
            "request rejected: [secret redacted] [secret redacted]",
            "requête refusée : [secret redacted] [secret redacted]",
        )
    );
    assert!(!is_secret_name("Weather"));
    assert!(is_secret_name("weather_api2"));
}

#[test]
fn limits_secret_interpolation_to_http_headers_and_bodies() {
    let header_and_body = Effect::HttpRequest {
        method: HttpMethod::Post,
        url: "https://api.example.test/events".to_owned(),
        query: vec![("mode".to_owned(), "safe".to_owned())],
        headers: vec![(
            "Authorization".to_owned(),
            "Bearer {secret:access_token}".to_owned(),
        )],
        retry: None,
        timeout_seconds: None,
        pagination: None,
        body: Some(r#"{"key":"{secret:access_token}","other":"{secret:webhook_key}"}"#.to_owned()),
    };
    assert_eq!(
        secret_names_for_effects(std::slice::from_ref(&header_and_body))
            .expect("allowed secret locations"),
        BTreeSet::from(["access_token".to_owned(), "webhook_key".to_owned()])
    );

    let nested = Effect::Parallel {
        effects: vec![
            Effect::Retry {
                attempts: 2,
                backoff_seconds: 1,
                effect: Box::new(header_and_body.clone()),
            },
            Effect::ActionTimeout {
                seconds: 5,
                effect: Box::new(Effect::MeasureDuration {
                    label: "request".to_owned(),
                    effects: vec![header_and_body.clone()],
                }),
            },
        ],
    };
    assert_eq!(
        secret_names_for_effects(&[nested]).expect("nested HTTP secrets resolve"),
        BTreeSet::from(["access_token".to_owned(), "webhook_key".to_owned()])
    );

    let basic_template = format!("Basic {}", BASE64.encode("client:{secret:access_token}"));
    let basic_auth = Effect::HttpRequest {
        method: HttpMethod::Get,
        url: "https://api.example.test/events".to_owned(),
        query: vec![],
        headers: vec![("Authorization".to_owned(), basic_template.clone())],
        retry: None,
        timeout_seconds: None,
        pagination: None,
        body: None,
    };
    assert_eq!(
        secret_names_for_effects(&[basic_auth]).expect("Basic auth is decoded before send"),
        BTreeSet::from(["access_token".to_owned()])
    );
    let resolver = SecretResolver {
        values: BTreeMap::from([("access_token".to_owned(), "s3cr3t".to_owned())]),
    };
    assert_eq!(
        resolver
            .render_header("Authorization", &basic_template)
            .expect("Basic auth is re-encoded after resolution"),
        format!("Basic {}", BASE64.encode("client:s3cr3t"))
    );

    let query_secret = Effect::HttpRequest {
        method: HttpMethod::Get,
        url: "https://api.example.test/events".to_owned(),
        query: vec![("token".to_owned(), "{secret:access_token}".to_owned())],
        headers: vec![],
        retry: None,
        timeout_seconds: None,
        pagination: None,
        body: None,
    };
    assert!(secret_names_for_effects(&[query_secret]).is_err());

    let url_secret = Effect::HttpRequest {
        method: HttpMethod::Get,
        url: "https://api.example.test/{secret:access_token}".to_owned(),
        query: vec![],
        headers: vec![],
        retry: None,
        timeout_seconds: None,
        pagination: None,
        body: None,
    };
    assert!(secret_names_for_effects(&[url_secret]).is_err());
}

#[sqlx::test(migrations = "../../migrations")]
async fn sends_the_images_of_the_cloud_with_the_message(db: sqlx::PgPool) {
    let (storage, objects) = test_support::object_storage().await;
    let bot = test_support::bot_with_environments(&db).await.bot;
    let [image, gone] = [uuid::Uuid::new_v4(), uuid::Uuid::new_v4()];
    let owner = sqlx::query_scalar!(
        "INSERT INTO media (id, owner_id, name, content_type, bytes, width, height, sha256,
                            source_sha256, ready_at)
         SELECT $1, owner_id, 'photo', 'image/png', 10, 8, 8, sha256(''), sha256(''), now()
         FROM bots WHERE id = $2
         RETURNING owner_id",
        image,
        bot,
    )
    .fetch_one(&db)
    .await
    .expect("image");
    let file = test_support::png(8, 8, 200);
    objects.put(&media_key(owner, image), file.clone());
    let pictures = Pictures::new(reqwest::Client::new(), db, Some(storage));

    let shown = format!("media:{image}");
    let canvas: disblock_program::Canvas = serde_json::from_value(serde_json::json!({
        "id": "card", "name": "Card", "width": 64, "height": 64,
        "background": { "type": "solid", "color": "#000000" },
        "elements": [{ "x": 0, "y": 0, "width": 64, "height": 64,
                       "shape": { "type": "image", "url": shown } }]
    }))
    .expect("a canvas");
    let embed = |image: &str, thumbnail: &str| RenderedEmbed {
        image_url: Some(image.to_owned()),
        thumbnail_url: Some(thumbnail.to_owned()),
        ..RenderedEmbed::default()
    };
    let missing = format!("media:{gone}");
    let payload = MessagePayload {
        embeds: vec![
            embed(&shown, &shown),
            embed("attachment://card.webp", &missing),
            embed(&missing, &missing),
        ],
        attachments: vec![RenderedAttachment {
            filename: "card.webp".to_owned(),
            content: AttachmentContent::Canvas(disblock_program::CanvasCall {
                canvas: std::sync::Arc::new(canvas),
                args: BTreeMap::new(),
                media: std::sync::Arc::new(BTreeSet::from([image.to_string()])),
            }),
        }],
        ..MessagePayload::default()
    };
    let files = MessageFiles::build(&pictures, bot, &payload)
        .await
        .expect("files");
    let [card, photo] = files.attachments.as_slice() else {
        panic!("the canvas, and the image once");
    };
    assert_eq!(photo.file, file);
    assert_eq!(photo.filename, format!("image-{image}.png"));
    assert_ne!(card.id, photo.id);

    // The canvas shows the colour of the image.
    let mut decoder =
        image_webp::WebPDecoder::new(std::io::Cursor::new(&card.file)).expect("a WebP image");
    let mut pixels = vec![0; decoder.output_buffer_size().expect("a size")];
    decoder.read_image(&mut pixels).expect("pixels");
    assert!(pixels[0] > 180, "red is {}", pixels[0]);

    // The embed that only showed a deleted image is left out.
    let embeds = build_rich(&payload, &files).expect("embeds").embeds;
    assert_eq!(embeds.len(), 2);
    let address = format!("attachment://{}", photo.filename);
    assert_eq!(embeds[0].image.as_ref().expect("an image").url, address);
    assert_eq!(embeds[0].thumbnail.as_ref().expect("an image").url, address);
    assert!(embeds[1].thumbnail.is_none());

    // An HTTP interaction cannot be answered with files: it is deferred first.
    let update = Effect::UpdateMessage {
        message: payload.clone(),
    };
    assert!(!first_response_plan(&[update], true).immediate);

    // A layout shows the images its program names, and no other.
    let layout_image = |named: bool| RenderedImage {
        url: shown.clone(),
        media: std::sync::Arc::new(named.then(|| image.to_string()).into_iter().collect()),
        description: None,
        spoiler: false,
    };
    let layout = |named: bool| MessagePayload {
        content: Some("Look".to_owned()),
        components: vec![RenderedComponentRow::Container {
            color: None,
            spoiler: false,
            components: vec![RenderedComponentRow::Gallery(vec![layout_image(named)])],
        }],
        layout: true,
        ..MessagePayload::default()
    };
    for (named, sent) in [(true, 1), (false, 0)] {
        let payload = layout(named);
        assert_eq!(payload.has_files(), named);
        let files = MessageFiles::build(&pictures, bot, &payload)
            .await
            .expect("files");
        assert_eq!(files.attachments.len(), sent);
        let components = build_rich(&payload, &files).expect("a layout").components;
        assert_eq!(components.len(), 1 + sent);
        let json = serde_json::to_string(&components).expect("json");
        assert_eq!(json.contains(&address), named, "{json}");
    }
}

#[tokio::test]
async fn sends_a_canvas_inside_its_embed() {
    let canvas: disblock_program::Canvas = serde_json::from_value(serde_json::json!({
        "id": "rank", "name": "Rank", "width": 64, "height": 32,
        "background": { "type": "solid", "color": "#5865F2" }
    }))
    .expect("a canvas");
    let payload = MessagePayload {
        embeds: vec![RenderedEmbed {
            image_url: Some("attachment://rank.webp".to_owned()),
            ..RenderedEmbed::default()
        }],
        attachments: vec![RenderedAttachment {
            filename: "rank.webp".to_owned(),
            content: AttachmentContent::Canvas(disblock_program::CanvasCall {
                canvas: std::sync::Arc::new(canvas),
                args: std::collections::BTreeMap::new(),
                media: std::sync::Arc::default(),
            }),
        }],
        ..MessagePayload::default()
    };

    let files = files_of(&payload).await;
    let message = build_rich(&payload, &files).expect("an embed that shows the canvas");
    let [file] = files.attachments.as_slice() else {
        panic!("one file");
    };
    let shown = message.embeds[0].image.as_ref().expect("an image");
    assert_eq!(shown.url, format!("attachment://{}", file.filename));
    assert_eq!(
        imagesize::image_type(&file.file).expect("an image"),
        imagesize::ImageType::Webp
    );
    twilight_http::Client::new(String::new())
        .create_message(Id::new(1))
        .embeds(&message.embeds)
        .attachments(&files.attachments)
        .try_into_request()
        .expect("twilight accepts the canvas and its embed");

    let layout = MessagePayload {
        embeds: Vec::new(),
        layout: true,
        ..payload
    };
    let files = files_of(&layout).await;
    let message = build_rich(&layout, &files).expect("a layout that shows the canvas");
    let [Component::MediaGallery(gallery)] = message.components.as_slice() else {
        panic!("the canvas is shown as an image");
    };
    assert_eq!(gallery.items[0].media.url, "attachment://rank.webp");
}
