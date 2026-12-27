use std::collections::HashSet;
use std::sync::{Arc, Mutex};

use axum::Router;
use axum::extract::State as AxumState;
use axum::http::{HeaderMap, StatusCode as Status};
use reqwest::{Method, StatusCode};
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio::net::TcpListener;
use uuid::Uuid;

use super::delivery::{self, MAX_ATTEMPTS, deliver, next_delay, signature, take_due};
use crate::access::Scope;
use crate::public_api::tests::Harness;
use disblock_core::events::{self, EventKind, gather_failed_runs};
use disblock_core::guards;
use disblock_core::suspension::SuspensionReason;
use disblock_core::test_support::{
    WEBHOOK_SECRET, bot_with_environments, outgoing_webhook, queued_events, subscribe,
};
use disblock_runtime::outbound;

/// A server that keeps what it receives and answers with the status it is told.
#[derive(Clone)]
struct Receiver {
    url: String,
    answer: Arc<Mutex<Status>>,
    received: Arc<Mutex<Vec<(HeaderMap, String)>>>,
}

impl Receiver {
    async fn new() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("listener");
        let receiver = Self {
            url: format!("http://{}/hook", listener.local_addr().expect("address")),
            answer: Arc::new(Mutex::new(Status::NO_CONTENT)),
            received: Arc::default(),
        };
        let app = Router::new()
            .fallback(
                |AxumState(receiver): AxumState<Self>, headers: HeaderMap, body: String| async move {
                    receiver.received.lock().expect("received").push((headers, body));
                    *receiver.answer.lock().expect("answer")
                },
            )
            .with_state(receiver.clone());
        tokio::spawn(async move { axum::serve(listener, app).await });
        receiver
    }

    fn answer(&self, status: Status) {
        *self.answer.lock().expect("answer") = status;
    }

    fn received(&self) -> Vec<(HeaderMap, String)> {
        self.received.lock().expect("received").clone()
    }
}

/// Send everything due now, one pass per webhook. Returns how many were sent.
async fn send_due(api: &Harness) -> usize {
    let attempts = take_due(&api.db, &HashSet::new(), 10).await.expect("due");
    let count = attempts.len();
    for attempt in attempts {
        deliver(&api.db, &api.state.cipher, &api.state.http, attempt)
            .await
            .expect("recorded");
    }
    count
}

async fn make_due(db: &PgPool) {
    sqlx::query!("UPDATE webhook_deliveries SET next_attempt_at = now() WHERE status = 'pending'")
        .execute(db)
        .await
        .expect("due");
}

async fn suspend(db: &PgPool, bot: Uuid) {
    guards::suspend(db, bot, SuspensionReason::Admin, Some("spam"))
        .await
        .expect("suspend");
}

struct DeliveryState {
    status: String,
    attempts: i32,
    response_status: Option<i32>,
    error: Option<String>,
    wait_seconds: i32,
}

async fn only_delivery(db: &PgPool) -> DeliveryState {
    sqlx::query_as!(
        DeliveryState,
        r#"SELECT status, attempts, response_status, error,
                  extract(epoch FROM next_attempt_at - now())::int4 AS "wait_seconds!"
           FROM webhook_deliveries"#,
    )
    .fetch_one(db)
    .await
    .expect("one delivery")
}

/// The example of the Standard Webhooks specification.
#[test]
fn signs_as_the_specification_does() {
    assert_eq!(
        signature(
            WEBHOOK_SECRET,
            "msg_p5jXN8AQM9LWM0D4loKWxJek",
            1_614_265_330,
            r#"{"test": 2432232314}"#,
        ),
        "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE="
    );
}

#[test]
fn every_event_has_one_name() {
    for event in EventKind::ALL {
        assert_eq!(EventKind::parse(event.as_str()), Some(event));
        assert_eq!(json!(event), event.as_str());
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn events_reach_the_webhooks_that_ask(db: PgPool) {
    let bot = bot_with_environments(&db).await.bot;
    let other = bot_with_environments(&db).await.bot;
    let not_asking =
        outgoing_webhook(&db, bot, "https://b.example", &[EventKind::QuotaReached]).await;
    let asking = outgoing_webhook(&db, bot, "https://a.example", &[EventKind::BotSuspended]).await;
    let of_another =
        outgoing_webhook(&db, other, "https://c.example", &[EventKind::BotSuspended]).await;
    subscribe(&db, other, Some("max")).await;

    suspend(&db, bot).await;
    assert!(
        queued_events(&db, asking).await.is_empty(),
        "Free has one: the oldest"
    );

    subscribe(&db, bot, Some("pro")).await;
    guards::resume(&db, bot).await.expect("resume");
    suspend(&db, bot).await;
    suspend(&db, bot).await;
    assert_eq!(
        queued_events(&db, asking).await,
        [(
            "bot.suspended".to_owned(),
            json!({ "bot": { "id": bot, "name": "bot" }, "reason": "admin", "note": "spam" })
        )],
        "told once: the bot was already suspended the second time"
    );
    assert!(queued_events(&db, not_asking).await.is_empty());
    assert!(queued_events(&db, of_another).await.is_empty());
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_deployment_tells_its_version_and_why_it_failed(db: PgPool) {
    let api = Harness::new(db).await;
    api.insert_version(4, None).await;
    api.hold().await;
    subscribe(&api.db, api.fixture.bot, Some("pro")).await;
    let webhook = outgoing_webhook(
        &api.db,
        api.fixture.bot,
        "https://example.com",
        &[EventKind::DeploymentSucceeded, EventKind::DeploymentFailed],
    )
    .await;
    let token = api.token(api.owner, &[Scope::DeployTest], None).await;
    let (status, _) = api.deploy(&token, "test", 4).await;
    assert_eq!(status, StatusCode::OK);

    let version = sqlx::query_scalar!("SELECT id FROM bot_versions")
        .fetch_one(&api.db)
        .await
        .expect("version");
    let mut conn = api.db.acquire().await.expect("connection");
    events::deployment(
        &mut conn,
        api.fixture.production,
        version,
        Err("Missing Access"),
    )
    .await
    .expect("event");
    drop(conn);

    let bot = json!({ "id": api.fixture.bot, "name": "bot" });
    assert_eq!(
        queued_events(&api.db, webhook).await,
        [
            (
                "deployment.succeeded".to_owned(),
                json!({ "bot": bot, "environment": "test", "version": 4 })
            ),
            (
                "deployment.failed".to_owned(),
                json!({
                    "bot": bot, "environment": "production", "version": 4,
                    "reason": "Missing Access"
                })
            ),
        ]
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn failed_runs_are_told_together(db: PgPool) {
    let bot = bot_with_environments(&db).await;
    subscribe(&db, bot.bot, Some("pro")).await;
    let webhook = outgoing_webhook(
        &db,
        bot.bot,
        "https://example.com",
        &[EventKind::RunsFailed],
    )
    .await;
    sqlx::query!(
        "INSERT INTO executions (bot_id, environment_id, trigger, success, error, duration_ms, created_at)
         SELECT $1::uuid, $1::uuid, '/ping', false, 'Missing Access', 5, now() - interval '2 minutes'
           FROM generate_series(1, 300)
         UNION ALL
         SELECT $1, $2::uuid, '/pong', false, 'Unknown Message', 5, now() - interval '1 minute'
         UNION ALL
         SELECT $1, $1, '/ping', true, NULL, 5, now() - interval '1 minute'
         UNION ALL
         SELECT $1, $1, '/old', false, 'before the webhook', 5, now() - interval '10 minutes'",
        bot.bot,
        bot.test,
    )
    .execute(&db)
    .await
    .expect("executions");

    gather_failed_runs(&db).await.expect("gather");
    assert_eq!(
        queued_events(&db, webhook).await.len(),
        0,
        "nothing failed since the webhook exists"
    );
    sqlx::query!("UPDATE outgoing_webhooks SET runs_seen_until = now() - interval '6 minutes'")
        .execute(&db)
        .await
        .expect("later");
    gather_failed_runs(&db).await.expect("gather");
    gather_failed_runs(&db).await.expect("gather again");

    let told = queued_events(&db, webhook).await;
    assert_eq!(told.len(), 1);
    let (event, data) = &told[0];
    assert_eq!(event, "runs.failed");
    assert_eq!(data["total"], 301);
    let failures = data["failures"].as_array().expect("failures");
    assert_eq!(failures.len(), 2);
    assert_eq!(failures[0]["count"], 300);
    assert_eq!(failures[0]["trigger"], "/ping");
    assert_eq!(failures[0]["error"], "Missing Access");
    assert_eq!(failures[0]["environment"], "production");
    assert_eq!(failures[1]["environment"], "test");

    // Without failure, nothing is told.
    sqlx::query!("DELETE FROM executions")
        .execute(&db)
        .await
        .expect("no run");
    sqlx::query!("UPDATE outgoing_webhooks SET runs_seen_until = now() - interval '6 minutes'")
        .execute(&db)
        .await
        .expect("later");
    gather_failed_runs(&db).await.expect("gather");
    assert_eq!(queued_events(&db, webhook).await.len(), 1);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_delivery_is_signed_and_sent_once(db: PgPool) {
    let api = Harness::new(db).await;
    let receiver = Receiver::new().await;
    subscribe(&api.db, api.fixture.bot, Some("pro")).await;
    outgoing_webhook(
        &api.db,
        api.fixture.bot,
        &receiver.url,
        &[EventKind::BotSuspended],
    )
    .await;
    suspend(&api.db, api.fixture.bot).await;
    assert_eq!(send_due(&api).await, 1);
    make_due(&api.db).await;
    assert_eq!(send_due(&api).await, 0);

    let received = receiver.received();
    let [(headers, body)] = received.as_slice() else {
        panic!("one request expected, got {}", received.len());
    };
    let header = |name: &str| headers[name].to_str().expect("text").to_owned();
    let timestamp: i64 = header("webhook-timestamp").parse().expect("timestamp");
    assert!((time::OffsetDateTime::now_utc().unix_timestamp() - timestamp).abs() < 60);
    assert_eq!(
        header("webhook-signature"),
        signature(WEBHOOK_SECRET, &header("webhook-id"), timestamp, body)
    );
    assert_eq!(header("content-type"), "application/json");
    let body: Value = serde_json::from_str(body).expect("JSON");
    assert_eq!(body["type"], "bot.suspended");
    assert_eq!(body["data"]["bot"]["name"], "bot");
    assert!(
        body["timestamp"]
            .as_str()
            .is_some_and(|at| at.ends_with('Z') && at.len() == 20),
        "{}",
        body["timestamp"]
    );
    let delivery = only_delivery(&api.db).await;
    assert_eq!(delivery.status, "delivered");
    assert_eq!(
        (delivery.attempts, delivery.response_status),
        (1, Some(204))
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_failed_delivery_is_made_again_later_then_given_up(db: PgPool) {
    let api = Harness::new(db).await;
    let receiver = Receiver::new().await;
    receiver.answer(Status::INTERNAL_SERVER_ERROR);
    subscribe(&api.db, api.fixture.bot, Some("pro")).await;
    outgoing_webhook(
        &api.db,
        api.fixture.bot,
        &receiver.url,
        &[EventKind::BotSuspended],
    )
    .await;
    suspend(&api.db, api.fixture.bot).await;

    let waits = [60, 300, 1_800, 7_200, 28_800, 86_400];
    for (attempt, wait) in (1..).zip(waits) {
        assert_eq!(send_due(&api).await, 1);
        assert_eq!(send_due(&api).await, 0, "not before its time");
        let delivery = only_delivery(&api.db).await;
        assert_eq!(
            (delivery.status.as_str(), delivery.attempts),
            ("pending", attempt)
        );
        assert!(
            (delivery.wait_seconds - wait).abs() <= 5,
            "{}",
            delivery.wait_seconds
        );
        assert_eq!(delivery.response_status, Some(500));
        assert_eq!(delivery.error.as_deref(), Some("the address answered 500"));
        make_due(&api.db).await;
    }
    assert_eq!(send_due(&api).await, 1);
    let delivery = only_delivery(&api.db).await;
    assert_eq!(
        (delivery.status.as_str(), delivery.attempts),
        ("failed", MAX_ATTEMPTS)
    );
    let ids: HashSet<_> = receiver
        .received()
        .iter()
        .map(|(headers, _)| headers["webhook-id"].clone())
        .collect();
    assert_eq!(ids.len(), 1, "every attempt carries the same ID");
    let still_on = sqlx::query_scalar!("SELECT enabled FROM outgoing_webhooks")
        .fetch_one(&api.db)
        .await
        .expect("webhook");
    assert!(still_on, "one lost event does not turn the webhook off");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_webhook_that_only_fails_is_turned_off(db: PgPool) {
    let api = Harness::new(db).await;
    let receiver = Receiver::new().await;
    receiver.answer(Status::BAD_GATEWAY);
    subscribe(&api.db, api.fixture.bot, Some("pro")).await;
    let lasting = outgoing_webhook(
        &api.db,
        api.fixture.bot,
        &receiver.url,
        &[EventKind::BotSuspended],
    )
    .await;
    suspend(&api.db, api.fixture.bot).await;
    let state = || async {
        sqlx::query!(
            r#"SELECT enabled, gave_up_at IS NOT NULL AS "gave_up!",
                      failing_since IS NOT NULL AS "failing!"
               FROM outgoing_webhooks WHERE id = $1"#,
            lasting,
        )
        .fetch_one(&api.db)
        .await
        .map(|row| (row.enabled, row.gave_up, row.failing))
        .expect("webhook")
    };

    send_due(&api).await;
    assert_eq!(state().await, (true, false, true));
    sqlx::query!("UPDATE outgoing_webhooks SET failing_since = now() - interval '4 days'")
        .execute(&api.db)
        .await
        .expect("long ago");
    make_due(&api.db).await;
    send_due(&api).await;
    assert_eq!(state().await, (true, false, true), "it has attempts left");

    // Another event waits while the first one ends.
    guards::resume(&api.db, api.fixture.bot)
        .await
        .expect("resume");
    suspend(&api.db, api.fixture.bot).await;
    sqlx::query!(
        "UPDATE webhook_deliveries
         SET attempts = $1, next_attempt_at = now() - interval '1 hour' WHERE attempts > 0",
        MAX_ATTEMPTS - 1,
    )
    .execute(&api.db)
    .await
    .expect("last attempt");
    assert_eq!(send_due(&api).await, 1, "one at a time per webhook");
    assert_eq!(state().await, (false, true, true));
    let waiting = sqlx::query_scalar!(
        r#"SELECT count(*) AS "count!" FROM webhook_deliveries WHERE status = 'pending'"#
    )
    .fetch_one(&api.db)
    .await
    .expect("count");
    assert_eq!(waiting, 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_address_that_is_gone_is_not_called_again(db: PgPool) {
    let api = Harness::new(db).await;
    let receiver = Receiver::new().await;
    receiver.answer(Status::GONE);
    subscribe(&api.db, api.fixture.bot, Some("pro")).await;
    outgoing_webhook(
        &api.db,
        api.fixture.bot,
        &receiver.url,
        &[EventKind::BotSuspended],
    )
    .await;
    suspend(&api.db, api.fixture.bot).await;
    send_due(&api).await;
    make_due(&api.db).await;
    assert_eq!(send_due(&api).await, 0);
    let delivery = only_delivery(&api.db).await;
    assert_eq!(delivery.status, "failed");
    assert_eq!(delivery.error.as_deref(), Some("the address answered 410"));
}

/// The client the server runs with never reaches this computer or its network,
/// nor follows an address that sends it there.
#[sqlx::test(migrations = "../../migrations")]
async fn a_private_address_gets_nothing(db: PgPool) {
    let api = Harness::new(db).await;
    let receiver = Receiver::new().await;
    subscribe(&api.db, api.fixture.bot, Some("pro")).await;
    outgoing_webhook(
        &api.db,
        api.fixture.bot,
        &receiver.url.replace("127.0.0.1", "localhost"),
        &[EventKind::BotSuspended],
    )
    .await;
    suspend(&api.db, api.fixture.bot).await;
    let http = outbound::client().expect("client");
    for attempt in take_due(&api.db, &HashSet::new(), 10).await.expect("due") {
        deliver(&api.db, &api.state.cipher, &http, attempt)
            .await
            .expect("recorded");
    }
    assert!(receiver.received().is_empty());
    let delivery = only_delivery(&api.db).await;
    assert_eq!(delivery.response_status, None);
    assert!(
        delivery
            .error
            .is_some_and(|error| error.contains("not reachable from the Internet"))
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_worker_sends_what_is_queued(db: PgPool) {
    let api = Harness::new(db).await;
    let receiver = Receiver::new().await;
    subscribe(&api.db, api.fixture.bot, Some("pro")).await;
    let webhook = outgoing_webhook(
        &api.db,
        api.fixture.bot,
        &receiver.url,
        &[EventKind::BotSuspended],
    )
    .await;
    let mut conn = api.db.acquire().await.expect("connection");
    for _ in 0..5 {
        events::test(&mut conn, webhook).await.expect("test event");
    }
    drop(conn);
    let worker = tokio::spawn(delivery::run(
        api.db.clone(),
        api.state.cipher.clone(),
        api.state.http.clone(),
    ));
    tokio::time::timeout(std::time::Duration::from_secs(10), async {
        while receiver.received().len() < 5 {
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
    })
    .await
    .expect("the five deliveries");

    // The queue is empty: the worker sleeps until an event wakes it, even one
    // whose transaction ends later.
    tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    let mut tx = api.db.begin().await.expect("transaction");
    events::test(&mut tx, webhook).await.expect("test event");
    tokio::time::sleep(std::time::Duration::from_millis(1_500)).await;
    assert_eq!(receiver.received().len(), 5, "not committed yet");
    tx.commit().await.expect("commit");
    tokio::time::timeout(std::time::Duration::from_secs(10), async {
        while receiver.received().len() < 6 {
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
    })
    .await
    .expect("the event that woke the worker");
    worker.abort();
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_worker_waits_for_the_next_attempt(db: PgPool) {
    let bot = bot_with_environments(&db).await;
    subscribe(&db, bot.bot, Some("pro")).await;
    let nobody = HashSet::new();
    let next = async |busy: &HashSet<Uuid>| next_delay(&db, busy).await.expect("next");
    assert_eq!(next(&nobody).await, None, "nothing is pending");

    let webhook = outgoing_webhook(
        &db,
        bot.bot,
        "https://example.com",
        &[EventKind::BotSuspended],
    )
    .await;
    suspend(&db, bot.bot).await;
    assert_eq!(
        next(&nobody).await,
        Some(std::time::Duration::from_secs(1)),
        "due now"
    );
    assert_eq!(next(&HashSet::from([webhook])).await, None, "being sent");

    // Taken: its next attempt is the first retry, a minute later.
    assert_eq!(take_due(&db, &nobody, 1).await.expect("due").len(), 1);
    let delay = next(&nobody).await.expect("a retry");
    assert!((50..=60).contains(&delay.as_secs()), "{delay:?}");
}

impl Harness {
    /// Call the app's routes of the bot's webhooks, as its owner.
    async fn app(&self, method: Method, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        let path = format!("/bots/{}/outgoing-webhooks{path}", self.fixture.bot);
        self.signed_in(method, &path, body).await
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_owner_manages_webhooks_from_the_app(db: PgPool) {
    let api = Harness::new(db).await;
    let new = json!({
        "url": "https://example.com/hook",
        "events": ["runs.failed", "deployment.failed", "runs.failed"]
    });
    for url in [
        "http://example.com",
        "https://localhost/hook",
        "https://10.0.0.1",
        "https://user:password@example.com",
        "example.com",
        "file:///etc/passwd",
    ] {
        let body = json!({ "url": url, "events": ["runs.failed"] });
        let (status, _) = api.app(Method::POST, "", Some(body)).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{url}");
    }
    let nothing = json!({ "url": "https://example.com", "events": [] });
    let (status, _) = api.app(Method::POST, "", Some(nothing)).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let (status, created) = api.app(Method::POST, "", Some(new.clone())).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(
        created["events"],
        json!(["deployment.failed", "runs.failed"])
    );
    let secret = created["secret"].as_str().expect("secret");
    assert!(secret.starts_with("whsec_"));
    let hook = format!("/{}", created["id"].as_str().expect("id"));

    let (_, listed) = api.app(Method::GET, "", None).await;
    assert_eq!(listed.as_array().map(Vec::len), Some(1));
    assert_eq!(listed[0].get("secret"), None);

    let (status, renewed) = api.app(Method::POST, &format!("{hook}/secret"), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_ne!(renewed["secret"], created["secret"]);

    let (status, queued) = api.app(Method::POST, &format!("{hook}/test"), None).await;
    assert_eq!(status, StatusCode::ACCEPTED);
    assert_eq!(
        (&queued["event"], &queued["status"]),
        (&json!("webhook.test"), &json!("pending"))
    );

    let off = json!({ "enabled": false });
    let (status, updated) = api.app(Method::PATCH, &hook, Some(off)).await;
    assert_eq!(
        (status, &updated["enabled"]),
        (StatusCode::OK, &json!(false))
    );
    let (_, deliveries) = api
        .app(Method::GET, &format!("{hook}/deliveries"), None)
        .await;
    assert_eq!(deliveries[0]["status"], "failed");
    assert_eq!(deliveries[0]["error"], "the webhook was turned off");
    assert_eq!(deliveries[0]["next_attempt_at"], Value::Null);
    let replay = format!(
        "{hook}/deliveries/{}/replay",
        deliveries[0]["id"].as_str().expect("id")
    );
    let (status, _) = api.app(Method::POST, &replay, None).await;
    assert_eq!(status, StatusCode::CONFLICT);

    let on = json!({ "enabled": true, "url": "https://example.com/new" });
    let (_, updated) = api.app(Method::PATCH, &hook, Some(on)).await;
    assert_eq!(updated["url"], "https://example.com/new");
    let (status, queued) = api.app(Method::POST, &replay, None).await;
    assert_eq!(status, StatusCode::ACCEPTED);
    assert_eq!(
        (&queued["status"], &queued["attempts"]),
        (&json!("pending"), &json!(0))
    );
    let unknown = format!("{hook}/deliveries/{}/replay", Uuid::new_v4());
    let (status, _) = api.app(Method::POST, &unknown, None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _) = api.app(Method::DELETE, &hook, None).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (status, _) = api.app(Method::DELETE, &hook, None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_plan_bounds_the_webhooks_and_an_account_its_own(db: PgPool) {
    let api = Harness::new(db).await;
    subscribe(&api.db, api.fixture.bot, Some("pro")).await;
    let new = json!({ "url": "https://example.com", "events": ["bot.suspended"] });
    for _ in 0..3 {
        let (status, _) = api.app(Method::POST, "", Some(new.clone())).await;
        assert_eq!(status, StatusCode::CREATED);
    }
    let (status, _) = api.app(Method::POST, "", Some(new)).await;
    assert_eq!(status, StatusCode::CONFLICT);

    // Back on Free, only the oldest one on is told.
    subscribe(&api.db, api.fixture.bot, None).await;
    let over_limit = async || {
        let (_, listed) = api.app(Method::GET, "", None).await;
        let listed = listed.as_array().expect("webhooks").clone();
        let ids: Vec<String> = listed
            .iter()
            .map(|webhook| format!("/{}", webhook["id"].as_str().expect("id")))
            .collect();
        let over: Vec<bool> = listed
            .iter()
            .map(|webhook| webhook["over_limit"] == true)
            .collect();
        (ids, over)
    };
    let (ids, over) = over_limit().await;
    assert_eq!(over, [false, true, true]);
    let (status, _) = api
        .app(Method::POST, &format!("{}/test", ids[1]), None)
        .await;
    assert_eq!(status, StatusCode::CONFLICT);
    let switch = |enabled: bool| Some(json!({ "enabled": enabled }));
    let (status, _) = api.app(Method::PATCH, &ids[0], switch(false)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(over_limit().await.1, [false, false, true]);
    let (status, _) = api
        .app(Method::POST, &format!("{}/test", ids[1]), None)
        .await;
    assert_eq!(status, StatusCode::ACCEPTED);
    let (status, _) = api.app(Method::PATCH, &ids[0], switch(true)).await;
    assert_eq!(status, StatusCode::CONFLICT, "no room to turn it on again");

    let other = bot_with_environments(&api.db).await.bot;
    subscribe(&api.db, other, Some("pro")).await;
    let theirs = outgoing_webhook(
        &api.db,
        other,
        "https://example.com",
        &[EventKind::BotSuspended],
    )
    .await;
    for (method, path) in [
        (Method::DELETE, format!("/{theirs}")),
        (Method::POST, format!("/{theirs}/secret")),
        (Method::POST, format!("/{theirs}/test")),
        (Method::GET, format!("/{theirs}/deliveries")),
    ] {
        let (status, _) = api.app(method, &path, None).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{path}");
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_token_manages_webhooks_within_its_permissions(db: PgPool) {
    let api = Harness::new(db).await;
    let path = format!("/bots/{}/webhooks", api.fixture.bot);
    let reader = api
        .token(api.owner, &[Scope::BotsRead, Scope::LogsRead], None)
        .await;
    let (status, body) = api.get(&reader, &path).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["code"], "insufficient_scope");

    let manager = api.token(api.owner, &[Scope::WebhooksManage], None).await;
    let new = |events: Value| Some(json!({ "url": "https://example.com", "events": events }));
    subscribe(&api.db, api.fixture.bot, Some("pro")).await;

    // What fails is in the runs: `logs:read` guards it here too.
    let (status, _) = api
        .call(Method::POST, &manager, &path, new(json!(["runs.failed"])))
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let of_the_owner = outgoing_webhook(
        &api.db,
        api.fixture.bot,
        "https://example.com",
        &[EventKind::RunsFailed],
    )
    .await;
    let (status, _) = api
        .call(
            Method::PATCH,
            &manager,
            &format!("{path}/{of_the_owner}"),
            Some(json!({ "url": "https://elsewhere.example" })),
        )
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN);

    let (status, body) = api
        .call(Method::POST, &manager, &path, new(json!(["bot.exploded"])))
        .await;
    assert_eq!(
        (status, &body["code"]),
        (StatusCode::BAD_REQUEST, &json!("bad_request"))
    );
    let (status, created) = api
        .call(Method::POST, &manager, &path, new(json!(["bot.suspended"])))
        .await;
    assert_eq!(status, StatusCode::CREATED);
    assert!(created["secret"].is_string());
    let hook = format!("{path}/{}", created["id"].as_str().expect("id"));
    let (status, _) = api
        .call(Method::PATCH, &manager, &hook, Some(json!({ "event": [] })))
        .await;
    assert_eq!(
        status,
        StatusCode::BAD_REQUEST,
        "a misspelled field is told"
    );
    let (status, queued) = api
        .call(Method::POST, &manager, &format!("{hook}/test"), None)
        .await;
    assert_eq!(status, StatusCode::ACCEPTED);
    let (_, deliveries) = api.get(&manager, &format!("{hook}/deliveries")).await;
    assert_eq!(deliveries[0]["id"], queued["id"]);

    let elsewhere = api
        .token(api.owner, &[Scope::WebhooksManage], Some(&[Uuid::new_v4()]))
        .await;
    let (status, _) = api.get(&elsewhere, &path).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}
