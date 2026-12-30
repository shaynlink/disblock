//! The Discord servers a bot is in, as its owner sees them.

use std::cmp::Reverse;

use serde::{Deserialize, Serialize};
use twilight_http::Client;
use twilight_http::request::{Method, Request, RequestBuilder};
use twilight_http::response::marker::ListBody;
use twilight_http::routing::Route;
use twilight_model::channel::{Channel, ChannelType};
use twilight_model::guild::{Member, Permissions, Role};
use twilight_model::id::Id;
use twilight_model::id::marker::{GuildMarker, RoleMarker, UserMarker};
use uuid::Uuid;

use crate::{Runtime, RuntimeError, bot_client};

/// How many servers Discord lists at once, at most.
const PAGE_SIZE: usize = 200;

/// One page of the servers a bot is in, by increasing id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BotServerPage {
    pub servers: Vec<BotServer>,
    /// The `after` of the next page; `None` on the last one.
    pub next: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BotServer {
    pub id: Id<GuildMarker>,
    pub name: String,
    pub icon: Option<String>,
    pub members: Option<u64>,
    pub online: Option<u64>,
    /// What the bot's roles allow it there, before the channels' own rules.
    pub permissions: Permissions,
}

/// What Discord only tells about one server at a time.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BotServerDetails {
    pub id: String,
    pub description: Option<String>,
    pub owner_id: String,
    /// `None` when Discord did not return the owner's account.
    pub owner_name: Option<String>,
    /// The bot as a member of the server; `None` when Discord did not return it.
    pub bot: Option<BotMembership>,
    pub preferred_locale: String,
    pub boosts: u64,
    pub boost_level: u8,
    pub roles: usize,
    /// Channels without the categories; `None` when Discord did not list them.
    pub channels: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BotMembership {
    pub nickname: Option<String>,
    /// RFC 3339.
    pub joined_at: Option<String>,
    /// Highest first, without the one everyone has.
    pub roles: Vec<BotServerRole>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct BotServerRole {
    pub id: Id<RoleMarker>,
    pub name: String,
    /// 0 for a role without a color.
    pub color: u32,
    /// Discord made it for an application, such as the bot's own role.
    pub managed: bool,
}

/// A server in Discord's list. The library's own type leaves the counts out.
#[derive(Deserialize)]
struct ListedGuild {
    id: Id<GuildMarker>,
    name: String,
    icon: Option<String>,
    permissions: Permissions,
    approximate_member_count: Option<u64>,
    approximate_presence_count: Option<u64>,
}

#[derive(Deserialize)]
struct DetailedGuild {
    description: Option<String>,
    owner_id: Id<UserMarker>,
    preferred_locale: String,
    premium_subscription_count: Option<u64>,
    premium_tier: u8,
    roles: Vec<Role>,
}

impl From<ListedGuild> for BotServer {
    fn from(guild: ListedGuild) -> Self {
        Self {
            id: guild.id,
            name: guild.name,
            icon: guild.icon,
            members: guild.approximate_member_count,
            online: guild.approximate_presence_count,
            permissions: guild.permissions,
        }
    }
}

impl Runtime {
    /// The servers the environment's bot is in, from the one that follows `after`.
    pub async fn fetch_servers(
        &self,
        id: Uuid,
        after: Option<Id<GuildMarker>>,
    ) -> Result<BotServerPage, RuntimeError> {
        let http = bot_client(&self.load_token(id).await?);
        self.noting_rejection(id, list_servers(&http, after).await)
            .await
    }

    /// One server the environment's bot is in.
    pub async fn fetch_server(
        &self,
        id: Uuid,
        guild_id: Id<GuildMarker>,
    ) -> Result<BotServerDetails, RuntimeError> {
        let http = bot_client(&self.load_token(id).await?);
        self.noting_rejection(id, server_details(&http, guild_id).await)
            .await
    }
}

async fn list_servers(
    http: &Client,
    after: Option<Id<GuildMarker>>,
) -> Result<BotServerPage, RuntimeError> {
    let mut path = format!("users/@me/guilds?limit={PAGE_SIZE}&with_counts=true");
    if let Some(after) = after {
        path.push_str(&format!("&after={after}"));
    }
    let request = RequestBuilder::raw(Method::Get, path)
        .build()
        .map_err(|error| RuntimeError::unreadable(&error))?;
    let guilds = http
        .request::<ListBody<ListedGuild>>(request)
        .await
        .map_err(|error| {
            RuntimeError::from_http(
                &error,
                (
                    "Discord did not return the bot's servers",
                    "Discord n'a pas renvoyé les serveurs du bot",
                ),
            )
        })?
        .model()
        .await
        .map_err(|error| RuntimeError::unreadable(&error))?;
    let next = (guilds.len() == PAGE_SIZE)
        .then(|| guilds.iter().map(|guild| guild.id).max())
        .flatten()
        .map(|id| id.to_string());
    Ok(BotServerPage {
        servers: guilds.into_iter().map(BotServer::from).collect(),
        next,
    })
}

async fn server_details(
    http: &Client,
    guild_id: Id<GuildMarker>,
) -> Result<BotServerDetails, RuntimeError> {
    let guild = http
        .request::<DetailedGuild>(Request::from_route(&Route::GetGuild {
            guild_id: guild_id.get(),
            with_counts: false,
        }))
        .await
        .map_err(|error| {
            RuntimeError::from_http(
                &error,
                (
                    "Discord did not return this server",
                    "Discord n'a pas renvoyé ce serveur",
                ),
            )
        })?
        .model()
        .await
        .map_err(|error| RuntimeError::unreadable(&error))?;
    let (owner_name, bot, channels) = tokio::join!(
        user_name(http, guild.owner_id),
        bot_member(http, guild_id),
        channel_count(http, guild_id),
    );
    Ok(BotServerDetails {
        id: guild_id.to_string(),
        description: guild.description,
        owner_id: guild.owner_id.to_string(),
        owner_name,
        bot: bot.map(|member| membership(member, &guild.roles)),
        preferred_locale: guild.preferred_locale,
        boosts: guild.premium_subscription_count.unwrap_or(0),
        boost_level: guild.premium_tier,
        // Everyone has the role named after the server: it is not one its owner made.
        roles: guild.roles.len().saturating_sub(1),
        channels,
    })
}

async fn user_name(http: &Client, id: Id<UserMarker>) -> Option<String> {
    let user = http.user(id).await.ok()?.model().await.ok()?;
    Some(user.global_name.unwrap_or(user.name))
}

async fn bot_member(http: &Client, guild_id: Id<GuildMarker>) -> Option<Member> {
    let bot = http.current_user().await.ok()?.model().await.ok()?;
    http.guild_member(guild_id, bot.id)
        .await
        .ok()?
        .model()
        .await
        .ok()
}

fn membership(member: Member, roles: &[Role]) -> BotMembership {
    let mut held: Vec<&Role> = roles
        .iter()
        .filter(|role| member.roles.contains(&role.id))
        .collect();
    // Discord ranks two roles of the same position by age, the older above.
    held.sort_by_key(|role| (Reverse(role.position), role.id));
    BotMembership {
        nickname: member.nick,
        joined_at: member.joined_at.map(|at| at.iso_8601().to_string()),
        roles: held
            .into_iter()
            .map(|role| BotServerRole {
                id: role.id,
                name: role.name.clone(),
                color: role.colors.primary_color,
                managed: role.managed,
            })
            .collect(),
    }
}

async fn channel_count(http: &Client, guild_id: Id<GuildMarker>) -> Option<usize> {
    let channels: Vec<Channel> = http
        .guild_channels(guild_id)
        .await
        .ok()?
        .model()
        .await
        .ok()?;
    Some(
        channels
            .iter()
            .filter(|channel| channel.kind != ChannelType::GuildCategory)
            .count(),
    )
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use sqlx::PgPool;

    use super::*;
    use crate::test_support::{Harness, sent};

    fn listed(id: u64, permissions: &str) -> serde_json::Value {
        json!({
            "id": id.to_string(), "name": format!("Server {id}"), "icon": "a_hash",
            "owner": false, "permissions": permissions, "features": [],
            "approximate_member_count": 42, "approximate_presence_count": 7,
        })
    }

    fn role(id: u64, name: &str, position: i64) -> serde_json::Value {
        json!({
            "id": id.to_string(), "name": name, "position": position, "permissions": "0",
            "color": 0, "colors": {"primary_color": 0}, "hoist": false, "managed": false,
            "mentionable": false, "flags": 0,
        })
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn lists_the_servers_with_their_counts(db: PgPool) {
        let discord = Harness::new(db).await;
        discord.discord_answers(
            "GET /users/@me/guilds",
            200,
            json!([listed(5, "8"), listed(6, "2048")]),
        );
        let page = list_servers(&discord.bot.http, Some(Id::new(4)))
            .await
            .expect("servers");
        assert_eq!(page.next, None);
        assert_eq!(
            page.servers[0],
            BotServer {
                id: Id::new(5),
                name: "Server 5".to_owned(),
                icon: Some("a_hash".to_owned()),
                members: Some(42),
                online: Some(7),
                permissions: Permissions::ADMINISTRATOR,
            }
        );
        assert_eq!(page.servers[1].permissions, Permissions::SEND_MESSAGES);
        assert_eq!(
            sent(&discord.requests)[0].0,
            "GET /users/@me/guilds?limit=200&with_counts=true&after=4"
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_full_page_leads_to_the_next(db: PgPool) {
        let discord = Harness::new(db).await;
        let full: Vec<_> = (1..=PAGE_SIZE as u64).map(|id| listed(id, "0")).collect();
        discord.discord_answers("GET /users/@me/guilds", 200, json!(full));
        let page = list_servers(&discord.bot.http, None)
            .await
            .expect("servers");
        assert_eq!(page.next.as_deref(), Some("200"));
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn details_leave_out_what_discord_refuses(db: PgPool) {
        let discord = Harness::new(db).await;
        discord.discord_answers(
            "GET /guilds/5",
            200,
            json!({
                "id": "5", "name": "Server 5", "description": "A place", "owner_id": "9",
                "preferred_locale": "fr", "premium_subscription_count": 3, "premium_tier": 1,
                "roles": [role(5, "@everyone", 0), role(6, "Low", 1), role(7, "High", 2)],
            }),
        );
        discord.discord_answers(
            "GET /guilds/5/channels",
            200,
            json!([{"id": "1", "type": 4}, {"id": "2", "type": 0}]),
        );
        let refusal = json!({"code": 50001, "message": "Missing Access"});
        discord.discord_answers("GET /users/", 403, refusal);
        let details = server_details(&discord.bot.http, Id::new(5))
            .await
            .expect("details");
        assert_eq!(
            details,
            BotServerDetails {
                id: "5".to_owned(),
                description: Some("A place".to_owned()),
                owner_id: "9".to_owned(),
                owner_name: None,
                bot: None,
                preferred_locale: "fr".to_owned(),
                boosts: 3,
                boost_level: 1,
                roles: 2,
                channels: Some(1),
            }
        );
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn details_name_the_bots_roles_from_the_highest(db: PgPool) {
        let discord = Harness::new(db).await;
        discord.discord_answers(
            "GET /guilds/5",
            200,
            json!({
                "id": "5", "description": null, "owner_id": "9", "preferred_locale": "en-US",
                "premium_subscription_count": null, "premium_tier": 0,
                "roles": [
                    role(5, "@everyone", 0), role(6, "Low", 1), role(7, "Other", 2),
                    role(8, "High", 3),
                ],
            }),
        );
        let user = |id: &str| {
            json!({
                "id": id, "username": "name", "discriminator": "0", "avatar": null, "bot": true,
                "mfa_enabled": false,
            })
        };
        discord.discord_answers("GET /users/@me", 200, user("10"));
        discord.discord_answers(
            "GET /guilds/5/members/10",
            200,
            json!({
                "user": user("10"), "nick": "Helper", "avatar": null, "roles": ["6", "8"],
                "joined_at": "2026-05-04T10:00:00.000000+00:00", "deaf": false, "mute": false,
                "flags": 0, "pending": false, "premium_since": null,
                "communication_disabled_until": null,
            }),
        );
        let bot = server_details(&discord.bot.http, Id::new(5))
            .await
            .expect("details")
            .bot
            .expect("the bot's membership");
        assert_eq!(bot.nickname.as_deref(), Some("Helper"));
        assert!(
            bot.joined_at
                .is_some_and(|at| at.starts_with("2026-05-04T10:00:00"))
        );
        let names: Vec<_> = bot.roles.iter().map(|role| role.name.as_str()).collect();
        assert_eq!(names, ["High", "Low"]);
    }

    #[sqlx::test(migrations = "../../migrations")]
    async fn a_server_the_bot_left_is_an_error(db: PgPool) {
        let discord = Harness::new(db).await;
        let refusal = json!({"code": 10004, "message": "Unknown Guild"});
        discord.discord_answers("GET /guilds/5", 404, refusal);
        assert!(matches!(
            server_details(&discord.bot.http, Id::new(5)).await,
            Err(RuntimeError::Discord(_))
        ));
    }
}
