//! Environment-scoped RSS subscriptions. WebSub wakes the reader, but the
//! original HTTPS feed remains the only source of entries, including on retries.
use crate::{BotContext, Runtime, dispatch, outbound};
use disblock_program::{
    Bilingual, CompiledProgram, French, Value,
    feeds::{Feed, MAX_BYTES, parse_feed},
};
use reqwest::{Client, Url};
use ring::{digest, hmac};
use sqlx::PgPool;
use std::{
    collections::HashMap,
    sync::{Arc, OnceLock, atomic::Ordering},
    time::Duration,
};
use tokio::{
    sync::{Mutex, Notify, watch},
    time::{Instant, sleep},
};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

const TIMEOUT: Duration = Duration::from_secs(8);
const POLL: Duration = Duration::from_secs(60);

fn public(raw: &str) -> Result<Url, Bilingual> {
    let url = Url::parse(raw)
        .map_err(|_| Bilingual::new("invalid feed URL", "URL de flux non valide"))?;
    if raw.len() > 2048
        || !raw.starts_with("https://")
        || raw.contains("{secret:")
        || raw.chars().any(|c| c.is_control() || c.is_whitespace())
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
    {
        return Err(Bilingual::new(
            "expected a public HTTPS URL without credentials or fragment",
            "une URL HTTPS publique est attendue, sans identifiants ni fragment",
        ));
    }
    outbound::check_host(
        url.host_str()
            .ok_or_else(|| Bilingual::new("missing host", "il manque l'hôte"))?,
    )
    .map_err(|error| error.bilingual())?;
    Ok(url)
}

/// Some feeds advertise WebSub only in the HTTP response, outside the XML.
fn discovery(headers: &reqwest::header::HeaderMap, rel: &str) -> Option<String> {
    headers
        .get_all(reqwest::header::LINK)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|line| line.split(','))
        .find_map(|link| {
            let (target, params) = link.trim().strip_prefix('<')?.split_once('>')?;
            let matched = params
                .split(';')
                .filter_map(|p| p.trim().split_once('='))
                .any(|(key, value)| {
                    key.eq_ignore_ascii_case("rel")
                        && value
                            .trim_matches('"')
                            .split_ascii_whitespace()
                            .any(|r| r == rel)
                });
            (matched && public(target).is_ok()).then(|| target.to_string())
        })
}

pub(crate) async fn read(client: &Client, url: &str) -> Result<Feed, Bilingual> {
    let mut response = client
        .get(public(url)?)
        .timeout(TIMEOUT)
        .send()
        .await
        .map_err(|_| Bilingual::new("feed unavailable", "flux inaccessible"))?;
    if !response.status().is_success() {
        return Err(Bilingual::new(
            format!("feed returned HTTP {}", response.status()),
            format!("le flux a répondu HTTP {}", response.status()),
        ));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| Bilingual::new("could not read feed", "impossible de lire le flux"))?
    {
        if bytes.len() + chunk.len() > MAX_BYTES {
            return Err(Bilingual::new(
                "feed exceeds 512 KiB",
                "le flux dépasse 512 Kio",
            ));
        }
        bytes.extend_from_slice(&chunk);
    }
    let xml = std::str::from_utf8(&bytes)
        .map_err(|_| Bilingual::new("expected a UTF-8 feed", "un flux en UTF-8 est attendu"))?;
    let mut feed = parse_feed(xml).map_err(|error| error.bilingual())?;
    if let Some(hub) = discovery(response.headers(), "hub") {
        feed.hub = hub;
    }
    if let Some(topic) = discovery(response.headers(), "self") {
        feed.topic = topic;
    }
    if feed.topic.is_empty() {
        feed.topic = url.to_owned();
    }
    Ok(feed)
}

async fn post(client: &Client, hub: &str, fields: &[(&str, &str)]) -> Result<(), Bilingual> {
    let response = client
        .post(public(hub)?)
        .form(fields)
        .timeout(TIMEOUT)
        .send()
        .await
        .map_err(|_| Bilingual::new("WebSub hub unavailable", "hub WebSub inaccessible"))?;
    if response.status().is_success() {
        Ok(())
    } else {
        Err(Bilingual::new(
            format!("WebSub hub returned HTTP {}", response.status()),
            format!("le hub WebSub a répondu HTTP {}", response.status()),
        ))
    }
}

pub(crate) async fn publish(client: &Client, hub: &str, url: &str) -> Result<(), Bilingual> {
    public(url)?;
    post(client, hub, &[("hub.mode", "publish"), ("hub.url", url)]).await
}

fn hash(s: &str) -> String {
    hex::encode(digest::digest(&digest::SHA256, s.as_bytes()))
}

/// A resumed feed takes a fresh baseline rather than replaying a pause.
pub(crate) async fn set_enabled(
    db: &PgPool,
    env: Uuid,
    url: &str,
    enabled: bool,
) -> Result<(), sqlx::Error> {
    let key = hash(url);
    if enabled {
        sqlx::query!(
            "DELETE FROM bot_feed_cursors WHERE environment_id=$1 AND feed_key=$2 AND paused",
            env,
            key
        )
        .execute(db)
        .await?;
    } else {
        sqlx::query!(
            "INSERT INTO bot_feed_cursors(environment_id,feed_key,seen,paused) VALUES($1,$2,'{}',TRUE) ON CONFLICT(environment_id,feed_key) DO UPDATE SET paused=TRUE",env,key
        ).execute(db).await?;
    }
    Ok(())
}

/// Serialize overlapping polls/restarts. The initial fetch only sets a baseline.
async fn claim(
    db: &PgPool,
    env: Uuid,
    url: &str,
    items: Vec<Value>,
) -> Result<Vec<Value>, sqlx::Error> {
    let key = hash(url);
    let mut tx = db.begin().await?;
    let initial = sqlx::query!(
        "INSERT INTO bot_feed_cursors(environment_id,feed_key,seen) VALUES ($1,$2,'{}') ON CONFLICT DO NOTHING",
        env, key
    ).execute(&mut *tx).await?.rows_affected()>0;
    let cursor = sqlx::query!(
        "SELECT seen, paused FROM bot_feed_cursors WHERE environment_id=$1 AND feed_key=$2 FOR UPDATE",
        env,
        key
    )
    .fetch_one(&mut *tx)
    .await?;
    if cursor.paused {
        return Ok(Vec::new());
    }
    let mut seen = cursor.seen;
    let mut fresh = Vec::new();
    let mut ids = Vec::new();
    for mut item in items {
        let Value::Object(ref mut obj) = item else {
            continue;
        };
        let Some(Value::Text(id)) = obj.get("id") else {
            continue;
        };
        if id.trim().is_empty() {
            continue;
        }
        let id = hash(id);
        if !seen.contains(&id) && !ids.contains(&id) {
            ids.push(id);
            if !initial {
                obj.insert("feed".into(), Value::Text(url.into()));
                fresh.push(item);
            }
        }
    }
    if !ids.is_empty() {
        ids.append(&mut seen);
        ids.truncate(512);
        sqlx::query!(
            "UPDATE bot_feed_cursors SET seen=$3 WHERE environment_id=$1 AND feed_key=$2",
            env,
            key,
            &ids
        )
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    fresh.reverse();
    Ok(fresh)
}

#[derive(Default)]
pub(crate) struct Subscriptions {
    pub(crate) origin: OnceLock<String>,
    active: Mutex<HashMap<Uuid, Lease>>,
}

struct Lease {
    topic: String,
    secret: String,
    wake: Arc<Notify>,
    renew: Instant,
    expires: Option<Instant>,
    closing: bool,
}

impl Runtime {
    /// Dedicated cookie-free webhook host.
    pub fn set_feed_origin(&self, origin: &str) {
        let _ = self
            .inner
            .feeds
            .origin
            .set(origin.trim_end_matches('/').to_owned());
    }

    pub async fn verify_feed(
        &self,
        id: Uuid,
        topic: &str,
        mode: &str,
        seconds: Option<u64>,
    ) -> bool {
        let mut active = self.inner.feeds.active.lock().await;
        let Some(lease) = active.get_mut(&id) else {
            return false;
        };
        if lease.topic != topic {
            return false;
        }
        if lease.closing {
            if mode == "unsubscribe" {
                lease.wake.notify_one();
                return true;
            }
            return false;
        }
        if mode != "subscribe" {
            return false;
        }
        let Some(seconds) = seconds.filter(|s| *s > 0) else {
            return false;
        };
        let duration = Duration::from_secs(seconds.min(86400));
        lease.renew = Instant::now() + duration / 2;
        lease.expires = Some(Instant::now() + duration);
        true
    }

    pub async fn wake_feed(&self, id: Uuid, signature: &str, body: &[u8]) -> bool {
        let active = self.inner.feeds.active.lock().await;
        let Some(lease) = active.get(&id) else {
            return false;
        };
        if lease.closing
            || lease.expires.is_none_or(|t| t <= Instant::now())
            || !signed(&lease.secret, signature, body)
        {
            return false;
        }
        lease.wake.notify_one();
        true
    }
}

fn signed(secret: &str, signature: &str, body: &[u8]) -> bool {
    let Some((algorithm, tag)) = signature.split_once('=') else {
        return false;
    };
    let algorithm = match algorithm {
        "sha1" => hmac::HMAC_SHA1_FOR_LEGACY_USE_ONLY,
        "sha256" => hmac::HMAC_SHA256,
        "sha384" => hmac::HMAC_SHA384,
        "sha512" => hmac::HMAC_SHA512,
        _ => return false,
    };
    let Ok(tag) = hex::decode(tag) else {
        return false;
    };
    hmac::verify(&hmac::Key::new(algorithm, secret.as_bytes()), body, &tag).is_ok()
}

struct Subscription {
    id: Uuid,
    hub: String,
    topic: String,
    callback: String,
    secret: String,
}

impl Subscription {
    async fn change(&self, client: &Client, mode: &str) -> Result<(), Bilingual> {
        post(
            client,
            &self.hub,
            &[
                ("hub.mode", mode),
                ("hub.topic", &self.topic),
                ("hub.callback", &self.callback),
                ("hub.verify", "async"),
                ("hub.secret", &self.secret),
                ("hub.lease_seconds", "3600"),
            ],
        )
        .await
    }
    async fn close(self, client: &Client, registry: &Subscriptions) {
        let ack = Arc::new(Notify::new());
        if let Some(lease) = registry.active.lock().await.get_mut(&self.id) {
            lease.closing = true;
            lease.wake = Arc::clone(&ack);
        }
        if self.change(client, "unsubscribe").await.is_ok() {
            let _ = tokio::time::timeout(TIMEOUT, ack.notified()).await;
        }
        registry.active.lock().await.remove(&self.id);
    }
}

async fn maintain(
    registry: &Subscriptions,
    client: &Client,
    subscription: &mut Option<Subscription>,
    feed: &Feed,
    wake: &Arc<Notify>,
) {
    let Some(origin) = registry.origin.get().filter(|s| s.starts_with("https://")) else {
        return;
    };
    if subscription
        .as_ref()
        .is_some_and(|s| s.hub != feed.hub || s.topic != feed.topic)
        && let Some(old) = subscription.take()
    {
        old.close(client, registry).await;
    }
    if public(&feed.hub).is_err() || public(&feed.topic).is_err() {
        return;
    }
    let sub = subscription.get_or_insert_with(|| {
        let id = Uuid::new_v4();
        Subscription {
            id,
            callback: format!("{origin}/webhooks/websub/feed/{id}"),
            secret: Uuid::new_v4().simple().to_string(),
            hub: feed.hub.clone(),
            topic: feed.topic.clone(),
        }
    });
    {
        let mut active = registry.active.lock().await;
        let lease = active.entry(sub.id).or_insert_with(|| Lease {
            topic: sub.topic.clone(),
            secret: sub.secret.clone(),
            wake: Arc::clone(wake),
            renew: Instant::now(),
            expires: None,
            closing: false,
        });
        if lease.renew > Instant::now() {
            return;
        }
        lease.renew = Instant::now() + Duration::from_secs(300);
    }
    if let Err(error) = sub.change(client, "subscribe").await {
        tracing::warn!(error = error.en, "WebSub subscription failed, polling feed");
    }
}

async fn follow(
    runtime: Runtime,
    bot: Arc<BotContext>,
    program: watch::Receiver<Arc<CompiledProgram>>,
    cancel: CancellationToken,
    url: String,
    websub: bool,
) {
    let wake = Arc::new(Notify::new());
    let mut subscription = None;
    let registry = &runtime.inner.feeds;
    loop {
        if cancel.is_cancelled() {
            break;
        }
        if !bot.held.load(Ordering::Relaxed) && !bot.over_server_limit.load(Ordering::Relaxed) {
            match read(&bot.outbound, &url).await {
                Ok(feed) => {
                    if cancel.is_cancelled() {
                        break;
                    }
                    if websub {
                        maintain(registry, &bot.outbound, &mut subscription, &feed, &wake).await;
                    }
                    if cancel.is_cancelled() {
                        break;
                    }
                    match claim(&bot.db, bot.environment_id, &url, feed.items).await {
                        Ok(items) => {
                            for item in items {
                                if cancel.is_cancelled() {
                                    break;
                                }
                                let _permit = runtime.inner.events.acquire(bot.id).await;
                                if cancel.is_cancelled() {
                                    break;
                                }
                                let current = program.borrow().clone();
                                dispatch::on_rss_item(&bot, &current, &url, &item).await;
                            }
                        }
                        Err(error) => tracing::error!(%error,"could not save RSS cursor"),
                    }
                }
                Err(error) => {
                    tracing::warn!(environment=%bot.environment_id, error = error.en, "RSS read failed")
                }
            }
        }
        tokio::select! {
            ()=cancel.cancelled()=>break,
            ()=sleep(POLL)=>{},
            ()=wake.notified()=>sleep(Duration::from_secs(2)).await,
        }
    }
    if let Some(sub) = subscription {
        sub.close(&bot.outbound, registry).await;
    }
}

pub(crate) async fn manage(
    runtime: Runtime,
    bot: Arc<BotContext>,
    mut program: watch::Receiver<Arc<CompiledProgram>>,
    cancel: CancellationToken,
) {
    let changed = bot.feed_wakeups.of(bot.environment_id);
    let mut workers: HashMap<(String, bool), CancellationToken> = HashMap::new();
    loop {
        let mut feeds: Vec<_> = program
            .borrow()
            .feeds()
            .map(|(url, push)| (url.to_owned(), push))
            .collect();
        let keys: Vec<_> = feeds.iter().map(|(url, _)| hash(url)).collect();
        if let Err(error) = sqlx::query!(
            "DELETE FROM bot_feed_cursors WHERE environment_id=$1 AND feed_key <> ALL($2)",
            bot.environment_id,
            &keys
        )
        .execute(&bot.db)
        .await
        {
            tracing::error!(%error,"could not retire RSS cursors");
        }
        if !feeds.is_empty() {
            match sqlx::query_scalar!(
                "SELECT feed_key FROM bot_feed_cursors WHERE environment_id=$1 AND paused",
                bot.environment_id
            )
            .fetch_all(&bot.db)
            .await
            {
                Ok(paused) => feeds.retain(|(url, _)| !paused.contains(&hash(url))),
                Err(error) => {
                    tracing::warn!(%error,"could not load RSS subscriptions");
                    tokio::select! {()=sleep(POLL)=>continue,()=cancel.cancelled()=>break}
                }
            }
        }
        workers.retain(|key, token| {
            if feeds.contains(key) {
                true
            } else {
                token.cancel();
                false
            }
        });
        for key in feeds {
            workers.entry(key.clone()).or_insert_with(|| {
                let token = cancel.child_token();
                tokio::spawn(follow(
                    runtime.clone(),
                    bot.clone(),
                    program.clone(),
                    token.clone(),
                    key.0,
                    key.1,
                ));
                token
            });
        }
        tokio::select! {
            ()=cancel.cancelled()=>break,
            ()=changed.notified()=>{},
            result=program.changed()=>if result.is_err(){break;},
        }
    }
    for worker in workers.values() {
        worker.cancel();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use disblock_core::test_support::bot_with_environments;

    fn items(ids: &[&str]) -> Vec<Value> {
        ids.iter()
            .map(|id| Value::Object([("id".into(), Value::Text((*id).into()))].into()))
            .collect()
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn baseline_then_new_only_even_on_concurrent_delivery(db: PgPool) {
        let bots = bot_with_environments(&db).await;
        let url = "https://disblock.org/blog/changelog/rss.xml";
        assert!(
            claim(&db, bots.production, url, items(&["first"]))
                .await
                .unwrap()
                .is_empty()
        );
        let next = || {
            claim(
                &db,
                bots.production,
                url,
                items(&["third", "third", "second", "first"]),
            )
        };
        let (a, b) = tokio::join!(next(), next());
        let mut delivered = a.unwrap();
        delivered.extend(b.unwrap());
        assert_eq!(delivered.len(), 2);
        assert_eq!(delivered[0].lookup_path("id").to_string(), "second");
        assert_eq!(delivered[1].lookup_path("feed").to_string(), url);
        assert!(next().await.unwrap().is_empty());
        assert!(
            claim(&db, bots.test, url, items(&["different"]))
                .await
                .unwrap()
                .is_empty()
        );
        assert_eq!(
            claim(&db, bots.production, url, items(&["different"]))
                .await
                .unwrap()
                .len(),
            1
        );
    }
    #[sqlx::test(migrations = "../../migrations")]
    async fn pause_and_resume_are_scoped_and_idempotent(db: PgPool) {
        let bots = bot_with_environments(&db).await;
        let url = "https://example.org/rss.xml";
        for env in [bots.test, bots.production] {
            claim(&db, env, url, items(&["first"])).await.unwrap();
        }
        set_enabled(&db, bots.test, url, false).await.unwrap();
        assert!(
            claim(&db, bots.test, url, items(&["second"]))
                .await
                .unwrap()
                .is_empty()
        );
        assert_eq!(
            claim(&db, bots.production, url, items(&["second"]))
                .await
                .unwrap()
                .len(),
            1
        );
        set_enabled(&db, bots.test, url, true).await.unwrap();
        assert!(
            claim(&db, bots.test, url, items(&["second"]))
                .await
                .unwrap()
                .is_empty()
        );
        set_enabled(&db, bots.test, url, true).await.unwrap();
        assert_eq!(
            claim(&db, bots.test, url, items(&["third"]))
                .await
                .unwrap()
                .len(),
            1
        );
    }

    #[test]
    fn websub_discovery_handles_combined_link_headers() {
        use reqwest::header::{HeaderMap, LINK};
        let mut headers = HeaderMap::new();
        headers.insert(
            LINK,
            r#"<https://example.org/a>; rel="self", <https://hub.example.org/>; rel="hub""#
                .parse()
                .unwrap(),
        );
        assert_eq!(
            discovery(&headers, "hub").as_deref(),
            Some("https://hub.example.org/")
        );
        assert_eq!(
            discovery(&headers, "self").as_deref(),
            Some("https://example.org/a")
        );
    }

    #[test]
    fn public_urls_and_authenticated_hints_only() {
        for raw in [
            "https://127.0.0.1/x",
            "https://[::1]/",
            "https://localhost/",
            "https://a:b@example.com/",
            "http://example.org",
            "https://example.org/{secret:key}",
        ] {
            assert!(public(raw).is_err());
        }
        let key = hmac::Key::new(hmac::HMAC_SHA256, b"key");
        let signature = format!("sha256={}", hex::encode(hmac::sign(&key, b"news").as_ref()));
        assert!(signed("key", &signature, b"news"));
        assert!(!signed("key", &signature, b"alert"));
        assert!(!signed("key", "", b"news"));
    }
}

#[cfg(test)]
mod delivery_tests {
    use super::*;
    use crate::{ExecutionLog, TokenCipher};

    #[tokio::test]
    async fn challenge_then_signed_delivery_and_unsubscribe() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let db = PgPool::connect_lazy("postgres://localhost/unused").unwrap();
        let (log, _writer) = ExecutionLog::spawn(db.clone());
        let runtime = Runtime::new(
            db,
            TokenCipher::new(&[7; 32]),
            log,
            "https://disblock.org",
            None,
        )
        .unwrap();
        let id = Uuid::new_v4();
        let topic = "https://example.org/news.xml";
        let wake = Arc::new(Notify::new());
        runtime.inner.feeds.active.lock().await.insert(
            id,
            Lease {
                topic: topic.into(),
                secret: "token".into(),
                wake: Arc::clone(&wake),
                renew: Instant::now(),
                expires: None,
                closing: false,
            },
        );
        let key = hmac::Key::new(hmac::HMAC_SHA1_FOR_LEGACY_USE_ONLY, b"token");
        let signature = format!("sha1={}", hex::encode(hmac::sign(&key, b"news").as_ref()));
        assert!(!runtime.wake_feed(id, &signature, b"news").await);
        assert!(
            !runtime
                .verify_feed(id, "other", "subscribe", Some(60))
                .await
        );
        assert!(runtime.verify_feed(id, topic, "subscribe", Some(60)).await);
        assert!(!runtime.wake_feed(id, &signature, b"fake").await);
        assert!(runtime.wake_feed(id, &signature, b"news").await);
        tokio::time::timeout(Duration::from_secs(1), wake.notified())
            .await
            .unwrap();
        runtime
            .inner
            .feeds
            .active
            .lock()
            .await
            .get_mut(&id)
            .unwrap()
            .closing = true;
        assert!(runtime.verify_feed(id, topic, "unsubscribe", None).await);
        assert!(!runtime.wake_feed(id, &signature, b"news").await);
    }

    #[tokio::test]
    #[ignore = "explicit smoke test against the public Disblock feeds"]
    async fn live_disblock_feeds() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = outbound::client().unwrap();
        for prefix in ["", "/fr"] {
            let url = format!("https://disblock.org{prefix}/blog/changelog/rss.xml");
            let feed = read(&client, &url).await.unwrap();
            assert_eq!(feed.topic, url);
            assert!(feed.hub.starts_with("https://"));
            assert!(feed.items.iter().any(|i| {
                i.lookup_path("link")
                    .to_string()
                    .contains("/blog/release-0-1-0/")
            }));
        }
    }
}
