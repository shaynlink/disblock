//! Messages made of layout components, on every way a run sends or edits one,
//! against a local stand-in for Discord.

use disblock_program::{
    AttachmentContent, MessagePayload, Program, RenderedAccessory, RenderedAttachment,
    RenderedComponentRow, RenderedImage,
};
use serde_json::{Value as Json, json};
use sqlx::PgPool;

use super::payloads::{MessageFiles, build_rich};
use super::reply::{InteractionReply, ReplyState};
use super::*;
use crate::test_support::{Harness, Requests, sent};

const TARGET: Target = Target {
    guild_id: Some(Id::new(10)),
    user_id: Some(Id::new(42)),
};
const SOURCE: (Id<ChannelMarker>, Id<MessageMarker>) = (Id::new(20), Id::new(30));
/// `IS_COMPONENTS_V2`, as Discord documents it.
const LAYOUT: u64 = 1 << 15;
const EPHEMERAL: u64 = 1 << 6;

/// A `go` button that runs `actions`.
fn program(actions: &Json) -> CompiledProgram {
    serde_json::from_value::<Program>(json!({"handlers": [
        {"trigger": {"type": "button_click", "id": "go"}, "actions": actions},
    ]}))
    .expect("program")
    .compile()
    .expect("compiles")
}

/// Click the button of a message that is a layout or not, and return the requests.
async fn click(harness: &Harness, actions: &Json, source_is_layout: bool) -> Vec<(String, Json)> {
    let event = Event {
        kind: EventKind::ButtonClick { id: "go" },
        context: Context {
            user_id: Some(42),
            guild_id: Some(10),
            channel_id: Some(20),
            message_id: Some(30),
            ..Context::default()
        },
    };
    let reply = Reply::Interaction(InteractionReply {
        id: Id::new(5),
        token: "interaction",
        locale: None,
        is_component: true,
        source_message: Some(SOURCE),
        original_is_source: false,
        source_is_layout,
        reply_is_layout: false,
        state: ReplyState::Pending,
        answered: false,
        ack: None,
    });
    interactions::run_interaction(
        &harness.bot,
        &program(actions),
        &event,
        TARGET,
        reply,
        "go",
        Notice::MissingButton,
    )
    .await;
    take(&harness.requests)
}

fn take(requests: &Requests) -> Vec<(String, Json)> {
    std::mem::take(&mut *sent(requests))
}

/// The kinds of the components, containers included, as Discord numbers them.
fn kinds(components: &Json) -> Vec<Json> {
    components
        .as_array()
        .expect("components")
        .iter()
        .map(|component| match component.get("components") {
            Some(children) if component["type"] == 17 => json!([17, kinds(children)]),
            _ => component["type"].clone(),
        })
        .collect()
}

fn layout() -> Json {
    json!([
        {"type": "container", "color": "#5865F2", "components": [
            {"type": "text", "content": "# Rules"},
            {"type": "separator", "line": false, "large": true},
            {"type": "section", "content": "Hello", "accessory":
                {"type": "image", "image": {"url": "https://disblock.org/a.png", "description": "A"}}},
            {"type": "buttons", "buttons": [{"type": "action", "id": "ok", "label": "OK", "style": "primary"}]},
        ]},
        {"type": "gallery", "images": [{"url": "https://disblock.org/b.png", "spoiler": true}]},
    ])
}

#[sqlx::test(migrations = "../../migrations")]
async fn every_new_message_carries_the_flag(db: PgPool) {
    let harness = Harness::new(db).await;
    let requests = click(
        &harness,
        &json!([
            {"type": "reply", "content": "First", "ephemeral": true, "components": layout()},
            {"type": "followup_interaction", "content": "Next", "ephemeral": true, "components": layout()},
            {"type": "send_message", "channel_id": "333333333333333333", "components": layout()},
        ]),
        false,
    )
    .await;
    let [(_, reply), (_, followup), (_, message)] = requests.as_slice() else {
        panic!("three messages: {requests:?}");
    };
    let body = json!([[17, [10, 14, 9, 1]], 12]);
    let with_content = json!([10, [17, [10, 14, 9, 1]], 12]);
    for (sent, flags, expected) in [
        (&reply["data"], LAYOUT | EPHEMERAL, &with_content),
        (followup, LAYOUT | EPHEMERAL, &with_content),
        (message, LAYOUT, &body),
    ] {
        assert_eq!(sent["flags"], flags, "{sent}");
        assert_eq!(&Json::from(kinds(&sent["components"])), expected);
        assert!(sent.get("content").is_none_or(Json::is_null), "{sent}");
        assert!(sent.get("embeds").is_none(), "{sent}");
    }
    let container = &message["components"][0];
    assert_eq!(container["accent_color"], 0x0058_65F2);
    assert_eq!(container["components"][1]["divider"], false);
    assert_eq!(container["components"][1]["spacing"], 2);
    assert_eq!(
        container["components"][2]["accessory"]["media"]["url"],
        "https://disblock.org/a.png"
    );
    assert_eq!(message["components"][1]["items"][0]["spoiler"], true);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_deferred_reply_becomes_a_layout(db: PgPool) {
    let harness = Harness::new(db).await;
    let requests = click(
        &harness,
        &json!([
            {"type": "send_message", "channel_id": "333333333333333333", "content": "log"},
            {"type": "reply", "components": layout()},
        ]),
        false,
    )
    .await;
    let (request, edit) = requests.last().expect("the reply");
    assert!(request.contains("/messages/@original"), "{request}");
    assert_eq!(edit["flags"], LAYOUT);
    assert_eq!(edit["content"], Json::Null);
}

#[sqlx::test(migrations = "../../migrations")]
async fn updating_a_plain_message_clears_what_a_layout_refuses(db: PgPool) {
    let harness = Harness::new(db).await;
    let actions = json!([{"type": "update_message", "content": "New", "components": layout()}]);
    let requests = click(&harness, &actions, false).await;
    let [(_, defer), (request, edit)] = requests.as_slice() else {
        panic!("a defer, then an edit: {requests:?}");
    };
    assert_eq!(defer["type"], 6);
    assert!(request.contains("/messages/@original"), "{request}");
    assert_eq!(edit["flags"], LAYOUT);
    assert_eq!(edit.get("content"), Some(&Json::Null));
    assert_eq!(edit["embeds"], json!([]));

    // The message is already a layout: one response is enough.
    let requests = click(&harness, &actions, true).await;
    let [(_, update)] = requests.as_slice() else {
        panic!("a single update: {requests:?}");
    };
    assert_eq!(update["type"], 7);
    assert_eq!(update["data"]["flags"], LAYOUT);
    assert!(update["data"].get("content").is_none_or(Json::is_null));
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_layout_stays_one_when_edited_with_text(db: PgPool) {
    let harness = Harness::new(db).await;
    let requests = click(
        &harness,
        &json!([{"type": "update_message", "content": "Closed"}]),
        true,
    )
    .await;
    let [(_, update)] = requests.as_slice() else {
        panic!("a single update: {requests:?}");
    };
    assert_eq!(update["data"]["flags"], LAYOUT);
    assert_eq!(update["data"]["components"][0]["content"], "Closed");

    // The first reply is a layout, so its later edit is one too.
    let requests = click(
        &harness,
        &json!([
            {"type": "reply", "components": layout()},
            {"type": "edit_original_interaction_response", "content": "Done"},
        ]),
        false,
    )
    .await;
    let (_, edit) = requests.last().expect("the edit");
    assert_eq!(edit["flags"], LAYOUT);
    assert_eq!(edit["content"], Json::Null);
    assert_eq!(edit["components"][0]["content"], "Done");

    click(
        &harness,
        &json!([{"type": "update_message", "embeds": [{"title": "Closed"}]}]),
        true,
    )
    .await;
    let recorded = harness.recorded().await;
    assert!(
        recorded.iter().any(|(_, error)| error
            .as_deref()
            .is_some_and(|error| error.contains("sent with layout blocks"))),
        "{recorded:?}"
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn editing_a_message_by_id_clears_what_a_layout_refuses(db: PgPool) {
    let harness = Harness::new(db).await;
    let requests = click(
        &harness,
        &json!([{"type": "edit_message", "channel_id": "333333333333333333",
            "message_id": "444444444444444444", "content": "New", "components": layout()}]),
        false,
    )
    .await;
    let (_, edit) = requests
        .iter()
        .find(|(request, _)| request.starts_with("PATCH /channels/"))
        .expect("the edit");
    assert_eq!(edit["flags"], LAYOUT);
    assert_eq!(edit.get("content"), Some(&Json::Null));
    assert_eq!(edit["embeds"], json!([]));
    assert_eq!(edit["components"][0]["content"], "New");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_free_bot_marks_its_layouts(db: PgPool) {
    let harness = Harness::new(db).await;
    harness.bot.watermark.store(true, Ordering::Relaxed);
    let requests = click(
        &harness,
        &json!([{"type": "reply", "components": layout()}]),
        false,
    )
    .await;
    let components = &requests[0].1["data"]["components"];
    assert_eq!(components[2]["content"], "-# Made with Disblock");
}

#[tokio::test]
async fn leaves_out_images_without_an_address_and_names_files_apart() {
    let image = |url: &str| RenderedImage {
        url: url.to_owned(),
        media: Arc::default(),
        description: None,
        spoiler: false,
    };
    let file = |name: &str| RenderedAttachment {
        filename: name.to_owned(),
        content: AttachmentContent::Text("a".to_owned()),
    };
    let mut payload = MessagePayload {
        content: Some("Files".to_owned()),
        components: vec![
            RenderedComponentRow::Gallery(vec![image(""), image("https://disblock.org/a.png")]),
            RenderedComponentRow::Gallery(vec![image(" ")]),
            RenderedComponentRow::Section {
                content: "Alone".to_owned(),
                accessory: RenderedAccessory::Image(image("")),
            },
        ],
        attachments: vec![file("my file.txt"), file("my_file.txt")],
        layout: true,
        ..MessagePayload::default()
    };
    let files = tests::files_of(&payload).await;
    let rich = build_rich(&payload, &files).expect("a layout");
    let components = serde_json::to_value(&rich.components).expect("json");
    assert_eq!(Json::from(kinds(&components)), json!([10, 13, 13, 12, 10]));
    assert_eq!(components[1]["file"]["url"], "attachment://my_file.txt");
    assert_eq!(components[2]["file"]["url"], "attachment://2-my_file.txt");
    let names: Vec<_> = files
        .attachments
        .into_iter()
        .map(|file| file.filename)
        .collect();
    assert_eq!(names, ["my_file.txt", "2-my_file.txt"]);

    payload.components = vec![RenderedComponentRow::Gallery(vec![image("not a link")])];
    let error = build_rich(&payload, &MessageFiles::default())
        .err()
        .expect("not an address");
    assert!(error.en.contains("`not a link`"), "{}", error.en);
}
