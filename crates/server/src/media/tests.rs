use serde_json::json;

use super::*;
use disblock_core::storage::incoming_key;
use disblock_core::test_support::{self, StoredObjects, png};

async fn account(db: &PgPool) -> Uuid {
    let id = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO users (id, discord_id, username, admitted_at) VALUES ($1, $2, 'owner', now())",
        id,
        id.to_string(),
    )
    .execute(db)
    .await
    .expect("user");
    id
}

async fn bot(db: &PgPool, owner_id: Uuid, workspace: serde_json::Value) -> Uuid {
    let id = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO bots (id, owner_id, application_id, name, workspace)
         VALUES ($1, $2, $3, 'greeter', $4)",
        id,
        owner_id,
        id.to_string(),
        workspace,
    )
    .execute(db)
    .await
    .expect("bot");
    id
}

fn upload(name: &str, file: &[u8]) -> BeginUpload {
    BeginUpload {
        name: name.to_owned(),
        content_type: "image/png".to_owned(),
        bytes: i64::try_from(file.len()).expect("a length"),
        source_sha256: hex::encode(Sha256::digest(file)),
    }
}

async fn awaited(db: &PgPool, owner_id: Uuid, body: &BeginUpload) -> Uuid {
    match reserve(db, owner_id, body).await.expect("room") {
        Reserved::Awaited(id) => id,
        Reserved::Known(media) => panic!("{} is already stored", media.id),
    }
}

/// Uploads a file as a browser does.
async fn import(
    db: &PgPool,
    storage: &ObjectStorage,
    objects: &StoredObjects,
    owner_id: Uuid,
    file: &[u8],
) -> Result<Media, ApiError> {
    let id = awaited(db, owner_id, &upload("photo.png", file)).await;
    objects.put(&incoming_key(id), file.to_vec());
    complete(db, storage, owner_id, id).await
}

async fn rows(db: &PgPool) -> i64 {
    sqlx::query_scalar!(r#"SELECT count(*) AS "count!" FROM media"#)
        .fetch_one(db)
        .await
        .expect("count")
}

#[sqlx::test(migrations = "../../migrations")]
async fn stores_a_checked_image_once(db: PgPool) {
    let (storage, objects) = test_support::object_storage().await;
    let owner = account(&db).await;
    let file = png(40, 30, 1);
    let mut sent = file.clone();
    sent.extend_from_slice(b"hidden behind the image");
    let media = import(&db, &storage, &objects, owner, &sent)
        .await
        .expect("an image");
    assert_eq!((media.width, media.height), (40, 30));
    assert_eq!(objects.get(&media_key(owner, media.id)), Some(file.clone()));
    assert_eq!(media.bytes, i64::try_from(file.len()).expect("a length"));

    // The same file is known before it is sent again, whatever its new name.
    let again = reserve(&db, owner, &upload("copy.png", &sent)).await;
    assert!(matches!(again, Ok(Reserved::Known(known)) if known == media));
    // Another file that holds the same picture is found once checked.
    let same = import(&db, &storage, &objects, owner, &file)
        .await
        .expect("an image");
    assert_eq!(same, media);
    assert_eq!(rows(&db).await, 1);
    // Completing twice answers the same.
    let twice = complete(&db, &storage, owner, media.id).await;
    assert_eq!(twice.expect("an image"), media);

    // Another account stores its own.
    let other = account(&db).await;
    let theirs = import(&db, &storage, &objects, other, &file)
        .await
        .expect("an image");
    assert_ne!(theirs.id, media.id);
    assert!(find(&db, other, media.id).await.expect("query").is_none());
}

#[sqlx::test(migrations = "../../migrations")]
async fn trusts_nothing_a_browser_says(db: PgPool) {
    let (storage, objects) = test_support::object_storage().await;
    let owner = account(&db).await;
    let svg = b"<svg xmlns='http://www.w3.org/2000/svg'/>";
    let refused = import(&db, &storage, &objects, owner, svg).await;
    assert!(matches!(refused, Err(ApiError::BadRequest(_))));

    // Heavier than announced.
    let file = png(40, 30, 1);
    let id = awaited(&db, owner, &upload("photo.png", &file[..20])).await;
    objects.put(&incoming_key(id), file.clone());
    let refused = complete(&db, &storage, owner, id).await;
    assert!(matches!(refused, Err(ApiError::BadRequest(_))));
    assert_eq!(rows(&db).await, 0);

    // Not uploaded yet, or awaited by someone else.
    let id = awaited(&db, owner, &upload("photo.png", &file)).await;
    let early = complete(&db, &storage, owner, id).await;
    assert!(matches!(early, Err(ApiError::Conflict(_))));
    let other = account(&db).await;
    let foreign = complete(&db, &storage, other, id).await;
    assert!(matches!(foreign, Err(ApiError::NotFound)));

    for wrong in [
        BeginUpload {
            content_type: "image/svg+xml".to_owned(),
            ..upload("a", &file)
        },
        BeginUpload {
            bytes: i64::try_from(MAX_FILE_BYTES).expect("a length") + 1,
            ..upload("a", &file)
        },
        BeginUpload {
            bytes: 0,
            ..upload("a", &file)
        },
        BeginUpload {
            source_sha256: "abc".to_owned(),
            ..upload("a", &file)
        },
    ] {
        let refused = reserve(&db, owner, &wrong).await;
        assert!(matches!(refused, Err(ApiError::BadRequest(_))), "{wrong:?}");
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn holds_imports_to_the_quota_of_the_account(db: PgPool) {
    let owner = account(&db).await;
    let heavy = |source: u8| BeginUpload {
        bytes: 4_000_000,
        ..upload("photo.png", &[source])
    };
    // Uploads that are awaited count.
    for source in 0..5 {
        awaited(&db, owner, &heavy(source)).await;
    }
    let refused = reserve(&db, owner, &heavy(5)).await;
    assert!(matches!(refused, Err(ApiError::Conflict(_))));
    // Trying a file again takes its room over.
    awaited(&db, owner, &heavy(4)).await;

    let paid = bot(&db, owner, json!({})).await;
    sqlx::query!(
        "INSERT INTO bot_subscriptions
           (bot_id, stripe_subscription_id, stripe_customer_id, status, plan, source_event_created_at)
         VALUES ($1, 'sub_1', 'cus_1', 'active', 'pro', now())",
        paid,
    )
    .execute(&db)
    .await
    .expect("subscription");
    awaited(&db, owner, &heavy(5)).await;
    let quota = CloudQuota::load(&db, owner).await.expect("quota");
    assert_eq!((quota.bytes, quota.files), (5_020_000_000, 10_050));

    // Nothing is deleted when the plan ends, but nothing more comes in.
    sqlx::query!("UPDATE bot_subscriptions SET status = 'canceled'")
        .execute(&db)
        .await
        .expect("cancellation");
    let refused = reserve(&db, owner, &heavy(6)).await;
    assert!(matches!(refused, Err(ApiError::Conflict(_))));
    assert_eq!(rows(&db).await, 6);

    sqlx::query!("UPDATE users SET admitted_at = NULL")
        .execute(&db)
        .await
        .expect("waiting list");
    let waiting = reserve(&db, owner, &heavy(7)).await;
    assert!(matches!(waiting, Err(ApiError::Forbidden(_))));
}

#[sqlx::test(migrations = "../../migrations")]
async fn deletes_the_files_of_deleted_images_and_accounts(db: PgPool) {
    let (storage, objects) = test_support::object_storage().await;
    let owner = account(&db).await;
    let mut kept = Vec::new();
    for red in 0..3 {
        let media = import(&db, &storage, &objects, owner, &png(8, 8, red))
            .await
            .expect("an image");
        kept.push(media_key(owner, media.id));
        if red == 0 {
            sqlx::query!("DELETE FROM media WHERE id = $1", media.id)
                .execute(&db)
                .await
                .expect("deletion");
        }
    }
    sweep(&db, &storage).await.expect("cleanup");
    assert!(objects.get(&kept[0]).is_none());
    assert!(objects.get(&kept[1]).is_some());
    // An address to upload may still be valid: its file goes later.
    let incoming = || {
        let keys = objects.keys();
        keys.iter()
            .filter(|key| key.starts_with("incoming/"))
            .count()
    };
    assert_eq!(incoming(), 3);

    // An upload that never came is dropped, then the whole account.
    awaited(&db, owner, &upload("photo.png", b"never sent")).await;
    sqlx::query!("UPDATE media SET created_at = now() - interval '2 hours'")
        .execute(&db)
        .await
        .expect("time");
    sweep(&db, &storage).await.expect("cleanup");
    assert_eq!(rows(&db).await, 2);
    sqlx::query!("DELETE FROM users WHERE id = $1", owner)
        .execute(&db)
        .await
        .expect("deletion");
    sqlx::query!("UPDATE media_deletions SET delete_after = now()")
        .execute(&db)
        .await
        .expect("time");
    sweep(&db, &storage).await.expect("cleanup");
    assert_eq!(objects.keys(), Vec::<String>::new());
    let queued = sqlx::query_scalar!(r#"SELECT count(*) AS "count!" FROM media_deletions"#)
        .fetch_one(&db)
        .await
        .expect("count");
    assert_eq!(queued, 0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn lists_and_searches_images_by_page(db: PgPool) {
    let owner = account(&db).await;
    sqlx::query!(
        "INSERT INTO media (id, owner_id, name, content_type, bytes, width, height, sha256,
                            source_sha256, created_at, ready_at)
         SELECT gen_random_uuid(), $1, 'Photo ' || n, 'image/webp', 10, 1, 1,
                sha256(n::text::bytea), sha256(n::text::bytea),
                timestamptz '2026-01-01' + (n / 7) * interval '1 microsecond', now()
         FROM generate_series(1, 100) AS n",
        owner,
    )
    .execute(&db)
    .await
    .expect("images");
    let mut names = std::collections::BTreeSet::new();
    let mut after = None;
    let mut pages = 0;
    loop {
        let page = list_page(&db, owner, "", after).await.expect("a page");
        assert_eq!(page.usage.files, 100);
        names.extend(page.items.into_iter().map(|media| media.name));
        pages += 1;
        let Some(next) = page.next else { break };
        after = Some(read_cursor(&next).expect("a place"));
    }
    assert_eq!((names.len(), pages), (100, 3));

    let found = list_page(&db, owner, " photo 42 ", None)
        .await
        .expect("a page");
    assert_eq!(found.items.len(), 1);
    // What looks like a pattern is only text.
    let found = list_page(&db, owner, "%", None).await.expect("a page");
    assert!(found.items.is_empty());
    let other = account(&db).await;
    let found = list_page(&db, other, "", None).await.expect("a page");
    assert!(found.items.is_empty());
    for wrong in ["", "1", "x_y", "99999999999999999999999999999999999999_y"] {
        assert!(read_cursor(wrong).is_none());
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn finds_the_bots_that_show_an_image(db: PgPool) {
    let owner = account(&db).await;
    let image = Uuid::new_v4();
    let shows = json!({ "image": format!("media:{image}") });
    let saved = bot(&db, owner, shows.clone()).await;
    let drafted = bot(&db, owner, json!({})).await;
    sqlx::query!(
        "INSERT INTO bot_drafts (bot_id, workspace) VALUES ($1, $2)",
        drafted,
        shows,
    )
    .execute(&db)
    .await
    .expect("draft");
    bot(&db, owner, json!({ "image": "media:" })).await;
    let other = account(&db).await;
    bot(&db, other, shows).await;

    let uses = find_uses(&db, owner, image).await.expect("uses");
    let found: Vec<_> = uses.iter().map(|one| (one.bot_id, one.live)).collect();
    assert_eq!(found, [(saved, false), (drafted, false)]);
}

#[test]
fn cleans_names() {
    assert_eq!(clean_name("  a\nb  ").as_deref(), Some("a b"));
    assert_eq!(clean_name(" \n "), None);
    assert_eq!(clean_name(&"é".repeat(300)), Some("é".repeat(100)));
}
