/** Every variable a text can hold between braces, with what it gives, in both languages. */
import type { Locale } from "../i18n/locales.ts";
import type { ValueType } from "./valueTypes.ts";
import { type Pair, pairText } from "../i18n/catalog.ts";

export const PLACEHOLDER_GROUPS = [
  "user",
  "channel",
  "message",
  "input",
  "event",
  "webhook",
  "created",
  "response",
  "variable",
  "time",
  "interaction",
] as const;
export type PlaceholderGroup = (typeof PLACEHOLDER_GROUPS)[number];

export const PLACEHOLDER_GROUP_NAMES: Readonly<Record<PlaceholderGroup, Pair>> = {
  user: { en: "User & role", fr: "Utilisateur et rôle" },
  channel: { en: "Channel & server", fr: "Salon et serveur" },
  message: { en: "Message & reaction", fr: "Message et réaction" },
  input: { en: "Command & form", fr: "Commande et formulaire" },
  event: { en: "Server event", fr: "Événement du serveur" },
  webhook: { en: "Incoming webhook", fr: "Webhook entrant" },
  created: { en: "Created by the blocks above", fr: "Créé par les blocs précédents" },
  response: { en: "HTTP & Discord replies", fr: "Réponses HTTP et Discord" },
  variable: { en: "Variables", fr: "Variables" },
  time: { en: "Date & time", fr: "Date et heure" },
  interaction: { en: "Interaction details", fr: "Détails de l'interaction" },
};

export interface PlaceholderEntry {
  /** As written in a text. `NAME`, `ID` and `PATH` stand for what the user fills in. */
  token: string;
  group: PlaceholderGroup;
  type: ValueType;
  description: Pair;
  /** What it can be replaced with; in both languages when it is made of words. */
  example: string | Pair;
}

export function placeholderExample(entry: PlaceholderEntry, locale: Locale): string {
  return typeof entry.example === "string" ? entry.example : pairText(entry.example, locale);
}

export const PLACEHOLDER_ENTRIES: readonly PlaceholderEntry[] = [
  {
    token: "{user}",
    group: "user",
    type: "String",
    description: {
      en: "Mention of the triggering user",
      fr: "Mention de l'utilisateur qui a déclenché l'action",
    },
    example: "<@123456789>",
  },
  {
    token: "{user.name}",
    group: "user",
    type: "String",
    description: {
      en: "Username or display name of the user",
      fr: "Nom affiché de l'utilisateur",
    },
    example: "alice",
  },
  {
    token: "{user.id}",
    group: "user",
    type: "String",
    description: {
      en: "Discord ID of the triggering user",
      fr: "ID Discord de l'utilisateur",
    },
    example: "100000000000000001",
  },
  {
    token: "{user.tag}",
    group: "user",
    type: "String",
    description: {
      en: "Discord account username, with a legacy #discriminator when Discord provides one",
      fr: "Nom de compte Discord, avec l'ancien #numéro quand Discord en donne un",
    },
    example: "alice#0420",
  },
  {
    token: "{user.avatar}",
    group: "user",
    type: "String",
    description: {
      en: "CDN URL for the triggering user's avatar, with Discord's default avatar fallback",
      fr: "Adresse de l'avatar, ou celle de l'avatar par défaut de Discord",
    },
    example: "https://cdn.discordapp.com/avatars/100000000000000001/hash.png?size=1024",
  },
  {
    token: "{user.is_bot}",
    group: "user",
    type: "Boolean",
    description: {
      en: "Whether the triggering Discord account is a bot",
      fr: "Indique si le compte est un bot",
    },
    example: "false",
  },
  {
    token: "{user.created_timestamp}",
    group: "user",
    type: "Number",
    description: {
      en: "When the Discord account was created, as a Unix timestamp",
      fr: "Date de création du compte, en timestamp Unix",
    },
    example: "1420070400",
  },
  {
    token: "{target}",
    group: "user",
    type: "String",
    description: {
      en: "Mention of the right-clicked user",
      fr: "Mention de l'utilisateur visé par le clic droit",
    },
    example: "<@987654321>",
  },
  {
    token: "{target.id}",
    group: "user",
    type: "String",
    description: {
      en: "ID of the right-clicked user or message",
      fr: "ID de l'utilisateur ou du message visé par le clic droit",
    },
    example: "987654321012345678",
  },
  {
    token: "{target.name}",
    group: "user",
    type: "String",
    description: {
      en: "Name of the right-clicked user, or of the message's author",
      fr: "Nom de l'utilisateur visé, ou de l'auteur du message visé",
    },
    example: "Ada",
  },
  {
    token: "{target.content}",
    group: "user",
    type: "String",
    description: {
      en: "Text of the right-clicked message",
      fr: "Texte du message visé par le clic droit",
    },
    example: { en: "hello world", fr: "bonjour tout le monde" },
  },
  {
    token: "{target.author}",
    group: "user",
    type: "String",
    description: {
      en: "Mention of the right-clicked message's author",
      fr: "Mention de l'auteur du message visé",
    },
    example: "<@123456789012345678>",
  },
  {
    token: "{target.author.id}",
    group: "user",
    type: "String",
    description: {
      en: "ID of the right-clicked message's author",
      fr: "ID de l'auteur du message visé",
    },
    example: "123456789012345678",
  },
  {
    token: "{role}",
    group: "user",
    type: "String",
    description: {
      en: "Mention of the role that changed",
      fr: "Mention du rôle concerné",
    },
    example: { en: "@Moderators", fr: "@Modérateurs" },
  },
  {
    token: "{role.id}",
    group: "user",
    type: "String",
    description: {
      en: "ID of the role that changed",
      fr: "ID du rôle concerné",
    },
    example: "444444444444444444",
  },
  {
    token: "{role.name}",
    group: "user",
    type: "String",
    description: {
      en: "Name of the role, without pinging it",
      fr: "Nom du rôle, sans le mentionner",
    },
    example: { en: "Moderators", fr: "Modérateurs" },
  },
  {
    token: "{channel}",
    group: "channel",
    type: "String",
    description: {
      en: "Mention link to the current channel",
      fr: "Lien vers le salon actuel",
    },
    example: "<#123456789>",
  },
  {
    token: "{channel.id}",
    group: "channel",
    type: "String",
    description: {
      en: "ID of the current channel",
      fr: "ID du salon actuel",
    },
    example: "123456789012345678",
  },
  {
    token: "{channel.name}",
    group: "channel",
    type: "String",
    description: {
      en: "Name of the current channel",
      fr: "Nom du salon actuel",
    },
    example: "general",
  },
  {
    token: "{channel.type}",
    group: "channel",
    type: "String",
    description: {
      en: "Discord type of the current channel when supplied by the event",
      fr: "Type Discord du salon, quand l'événement le donne",
    },
    example: "GuildText",
  },
  {
    token: "{channel.topic}",
    group: "channel",
    type: "String",
    description: {
      en: "Topic of the current channel when Discord supplied its full channel object",
      fr: "Sujet du salon, quand Discord le donne",
    },
    example: { en: "Read the rules", fr: "Lisez le règlement" },
  },
  {
    token: "{channel.parent_id}",
    group: "channel",
    type: "String",
    description: {
      en: "Parent category or thread channel ID when supplied by Discord",
      fr: "ID de la catégorie ou du salon parent, quand Discord le donne",
    },
    example: "123456789012345678",
  },
  {
    token: "{channel.nsfw}",
    group: "channel",
    type: "Boolean",
    description: {
      en: "Whether Discord marked the current channel as NSFW when supplied by the event",
      fr: "Indique si le salon est réservé aux adultes, quand Discord le donne",
    },
    example: "false",
  },
  {
    token: "{thread.name}",
    group: "channel",
    type: "String",
    description: {
      en: "Name of the new thread",
      fr: "Nom du nouveau fil",
    },
    example: { en: "Help with roles", fr: "Aide pour les rôles" },
  },
  {
    token: "{server.id}",
    group: "channel",
    type: "String",
    description: {
      en: "ID of the current server",
      fr: "ID du serveur actuel",
    },
    example: "111222333444555666",
  },
  {
    token: "{voice.previous_channel}",
    group: "channel",
    type: "String",
    description: {
      en: "Voice channel the member comes from",
      fr: "Salon vocal d'où vient le membre",
    },
    example: "#Lobby",
  },
  {
    token: "{voice.previous_channel_id}",
    group: "channel",
    type: "String",
    description: {
      en: "ID of the voice channel the member comes from",
      fr: "ID du salon vocal d'où vient le membre",
    },
    example: "123456789012345685",
  },
  {
    token: "{stage.topic}",
    group: "channel",
    type: "String",
    description: {
      en: "Topic of the Stage",
      fr: "Sujet de la conférence",
    },
    example: { en: "Community Town Hall", fr: "Assemblée de la communauté" },
  },
  {
    token: "{message.content}",
    group: "message",
    type: "String",
    description: {
      en: "Text content of the triggering message",
      fr: "Texte du message",
    },
    example: { en: "hello world", fr: "bonjour tout le monde" },
  },
  {
    token: "{message.id}",
    group: "message",
    type: "String",
    description: {
      en: "ID of the triggering message",
      fr: "ID du message",
    },
    example: "222222222222222222",
  },
  {
    token: "{message.author}",
    group: "message",
    type: "String",
    description: {
      en: "Mention of the triggering or source message author",
      fr: "Mention de l'auteur du message",
    },
    example: "<@123456789012345678>",
  },
  {
    token: "{message.author.id}",
    group: "message",
    type: "String",
    description: {
      en: "ID of the triggering or source message author",
      fr: "ID de l'auteur du message",
    },
    example: "123456789012345678",
  },
  {
    token: "{message.author.name}",
    group: "message",
    type: "String",
    description: {
      en: "Display name of the triggering or source message author",
      fr: "Nom affiché de l'auteur du message",
    },
    example: "Ada",
  },
  {
    token: "{message.author.tag}",
    group: "message",
    type: "String",
    description: {
      en: "Discord tag of the triggering or source message author",
      fr: "Nom de compte de l'auteur du message",
    },
    example: "Ada#0042",
  },
  {
    token: "{message.author.avatar}",
    group: "message",
    type: "String",
    description: {
      en: "Avatar CDN URL of the triggering or source message author",
      fr: "Adresse de l'avatar de l'auteur du message",
    },
    example: "https://cdn.discordapp.com/avatars/123456789012345678/hash.png",
  },
  {
    token: "{message.jump_url}",
    group: "message",
    type: "String",
    description: {
      en: "Direct Discord link to the triggering message, available for messages in a server",
      fr: "Lien direct vers le message, dans un serveur",
    },
    example:
      "https://discord.com/channels/111222333444555666/123456789012345679/123456789012345678",
  },
  {
    token: "{emoji}",
    group: "message",
    type: "String",
    description: {
      en: "Emoji of the reaction",
      fr: "Emoji de la réaction",
    },
    example: "👍",
  },
  {
    token: "{reaction.emoji.name}",
    group: "message",
    type: "String",
    description: {
      en: "Name of the reaction's emoji",
      fr: "Nom de l'emoji de la réaction",
    },
    example: "party",
  },
  {
    token: "{reaction.emoji.id}",
    group: "message",
    type: "String",
    description: {
      en: "ID of the reaction's custom emoji",
      fr: "ID de l'emoji personnalisé de la réaction",
    },
    example: "777777777777777777",
  },
  {
    token: "{option.NAME}",
    group: "input",
    type: "String",
    description: {
      en: "Value of a command option (replace NAME)",
      fr: "Valeur d'une option de la commande (remplacez NAME)",
    },
    example: "{option.reason}",
  },
  {
    token: "{selected}",
    group: "input",
    type: "String",
    description: {
      en: "Choice made in the menu",
      fr: "Choix fait dans le menu",
    },
    example: "billing",
  },
  {
    token: "{modal.ID}",
    group: "input",
    type: "String",
    description: {
      en: "Answer to a form field (replace ID)",
      fr: "Réponse à un champ du formulaire (remplacez ID)",
    },
    example: "{modal.summary}",
  },
  {
    token: "{interaction.context}",
    group: "interaction",
    type: "String",
    description: {
      en: "Where the interaction was used: guild, bot_dm or private_channel",
      fr: "Lieu de l'interaction : guild, bot_dm ou private_channel",
    },
    example: "guild",
  },
  {
    token: "{interaction.install}",
    group: "interaction",
    type: "String",
    description: {
      en: "How the app is installed there: guild_install, user_install or both",
      fr: "Installation de l'application : guild_install, user_install ou les deux",
    },
    example: "guild_install",
  },
  {
    token: "{interaction.bot_in_guild}",
    group: "interaction",
    type: "Boolean",
    description: {
      en: "Whether the bot is a member of the server",
      fr: "Indique si le bot est membre du serveur",
    },
    example: "true",
  },
  {
    token: "{interaction.authorizing_guild}",
    group: "interaction",
    type: "String",
    description: {
      en: "ID of the server that installed the app",
      fr: "ID du serveur qui a installé l'application",
    },
    example: "111222333444555666",
  },
  {
    token: "{interaction.authorizing_user}",
    group: "interaction",
    type: "String",
    description: {
      en: "ID of the user who installed the app",
      fr: "ID de l'utilisateur qui a installé l'application",
    },
    example: "100000000000000001",
  },
  {
    token: "{invite.code}",
    group: "event",
    type: "String",
    description: {
      en: "Code of the invite that was created or deleted",
      fr: "Code de l'invitation créée ou supprimée",
    },
    example: "abcXYZ",
  },
  {
    token: "{event.id}",
    group: "event",
    type: "String",
    description: {
      en: "ID of the scheduled event",
      fr: "ID de l'événement planifié",
    },
    example: "555555555555555555",
  },
  {
    token: "{event.name}",
    group: "event",
    type: "String",
    description: {
      en: "Name of the scheduled event",
      fr: "Nom de l'événement planifié",
    },
    example: { en: "Community night", fr: "Soirée de la communauté" },
  },
  {
    token: "{event.description}",
    group: "event",
    type: "String",
    description: {
      en: "Description of the scheduled event",
      fr: "Description de l'événement planifié",
    },
    example: { en: "Games and music", fr: "Jeux et musique" },
  },
  {
    token: "{audit.action}",
    group: "event",
    type: "String",
    description: {
      en: "What was done, from the audit log",
      fr: "Action enregistrée dans les logs d'audit",
    },
    example: "MemberBanAdd",
  },
  {
    token: "{audit.target_id}",
    group: "event",
    type: "String",
    description: {
      en: "ID of what the audit log entry is about",
      fr: "ID de la cible de l'action dans les logs d'audit",
    },
    example: "987654321012345678",
  },
  {
    token: "{audit.reason}",
    group: "event",
    type: "String",
    description: {
      en: "Reason written in the audit log",
      fr: "Raison inscrite dans les logs d'audit",
    },
    example: { en: "Spamming links", fr: "Spam de liens" },
  },
  {
    token: "{automod.keyword}",
    group: "event",
    type: "String",
    description: {
      en: "Word AutoMod matched",
      fr: "Mot repéré par AutoMod",
    },
    example: "spam",
  },
  {
    token: "{automod.content}",
    group: "event",
    type: "String",
    description: {
      en: "Text AutoMod flagged",
      fr: "Texte signalé par AutoMod",
    },
    example: { en: "buy spam now", fr: "achetez du spam" },
  },
  {
    token: "{automod.rule_id}",
    group: "event",
    type: "String",
    description: {
      en: "ID of the AutoMod rule",
      fr: "ID de la règle AutoMod",
    },
    example: "888888888888888888",
  },
  {
    token: "{poll.answer_id}",
    group: "event",
    type: "Number",
    description: {
      en: "Number of the answer voted for",
      fr: "Numéro de la réponse choisie dans le sondage",
    },
    example: "1",
  },
  {
    token: "{expression.count}",
    group: "event",
    type: "Number",
    description: {
      en: "How many emojis or stickers the server has now",
      fr: "Nombre d'emojis ou d'autocollants du serveur après le changement",
    },
    example: "42",
  },
  {
    token: "{error.message}",
    group: "event",
    type: "String",
    description: {
      en: "Why the run failed",
      fr: "Pourquoi l'exécution a échoué",
    },
    example: {
      en: "could not ban the member: the bot is missing a permission",
      fr: "impossible de bannir le membre : il manque une permission au bot",
    },
  },
  {
    token: "{error.trigger}",
    group: "event",
    type: "String",
    description: {
      en: "The trigger of the run that failed",
      fr: "Le déclencheur de l'exécution qui a échoué",
    },
    example: "/ban",
  },
  {
    token: "{webhook.json.PATH}",
    group: "webhook",
    type: "String",
    description: {
      en: "A value of the received JSON, by path (e.g. {webhook.json.order.id} or {webhook.json.items.0.sku})",
      fr: "Une valeur du JSON reçu, par son chemin (ex. {webhook.json.order.id} ou {webhook.json.items.0.sku})",
    },
    example: "{webhook.json.order.id}",
  },
  {
    token: "{webhook.query.NAME}",
    group: "webhook",
    type: "String",
    description: {
      en: "A parameter of the request's URL",
      fr: "Un paramètre de l'URL de la requête",
    },
    example: "{webhook.query.source}",
  },
  {
    token: "{webhook.header.NAME}",
    group: "webhook",
    type: "String",
    description: {
      en: "A header of the request, sensitive ones excluded (e.g. {webhook.header.x-github-event})",
      fr: "Un en-tête de la requête, hors en-têtes sensibles (ex. {webhook.header.x-github-event})",
    },
    example: "{webhook.header.x-github-event}",
  },
  {
    token: "{webhook.body}",
    group: "webhook",
    type: "String",
    description: {
      en: "The received text, as it came",
      fr: "Le texte reçu, tel quel",
    },
    example: '{"event":"order.created"}',
  },
  {
    token: "{webhook.method}",
    group: "webhook",
    type: "String",
    description: {
      en: "HTTP method of the request",
      fr: "Méthode HTTP de la requête",
    },
    example: "POST",
  },
  {
    token: "{webhook.name}",
    group: "webhook",
    type: "String",
    description: {
      en: "Name of the incoming webhook",
      fr: "Nom du webhook entrant",
    },
    example: "orders",
  },
  {
    token: "{created.channel}",
    group: "created",
    type: "String",
    description: {
      en: "Link to the channel created just before",
      fr: "Lien vers le salon créé juste avant",
    },
    example: "<#333333333>",
  },
  {
    token: "{created.channel.id}",
    group: "created",
    type: "String",
    description: {
      en: "ID of the channel created just before",
      fr: "ID du salon créé juste avant",
    },
    example: "333333333333333333",
  },
  {
    token: "{created.role}",
    group: "created",
    type: "String",
    description: {
      en: "Mention of the role created just before",
      fr: "Mention du rôle créé juste avant",
    },
    example: { en: "@Ticket Access", fr: "@Accès tickets" },
  },
  {
    token: "{created.role.id}",
    group: "created",
    type: "String",
    description: {
      en: "ID of the role created just before",
      fr: "ID du rôle créé juste avant",
    },
    example: "444444444444444444",
  },
  {
    token: "{created.invite.url}",
    group: "created",
    type: "String",
    description: {
      en: "Link of the invite created just before",
      fr: "Lien de l'invitation créée juste avant",
    },
    example: "https://discord.gg/abcXYZ",
  },
  {
    token: "{created.invite.code}",
    group: "created",
    type: "String",
    description: {
      en: "Code of the invite created just before",
      fr: "Code de l'invitation créée juste avant",
    },
    example: "abcXYZ",
  },
  {
    token: "{created.event.id}",
    group: "created",
    type: "String",
    description: {
      en: "ID of the scheduled event created just before",
      fr: "ID de l'événement planifié créé juste avant",
    },
    example: "555555555555555555",
  },
  {
    token: "{created.webhook.id}",
    group: "created",
    type: "String",
    description: {
      en: "ID of the webhook created just before",
      fr: "ID du webhook créé juste avant",
    },
    example: "666666666666666666",
  },
  {
    token: "{created.emoji.id}",
    group: "created",
    type: "String",
    description: {
      en: "ID of the emoji created just before",
      fr: "ID de l'emoji créé juste avant",
    },
    example: "777777777777777777",
  },
  {
    token: "{created.sticker.id}",
    group: "created",
    type: "String",
    description: {
      en: "ID of the sticker created just before",
      fr: "ID de l'autocollant créé juste avant",
    },
    example: "999999999999999999",
  },
  {
    token: "{created.task.id}",
    group: "created",
    type: "String",
    description: {
      en: "ID of the task scheduled just before",
      fr: "ID de la tâche planifiée juste avant",
    },
    example: "8cb4f0e2-90fb-4b54-a802-cc8fb95ebf86",
  },
  {
    token: "{http.json.PATH}",
    group: "response",
    type: "String",
    description: {
      en: "A value of the JSON reply, by path (e.g. {http.json.user.name} or {http.json.items.0.id})",
      fr: "Une valeur de la réponse JSON, par son chemin (ex. {http.json.user.name} ou {http.json.items.0.id})",
    },
    example: "{http.json.current.temp_c}",
  },
  {
    token: "{http.body}",
    group: "response",
    type: "String",
    description: {
      en: "Text of the HTTP reply, cut to 1,900 characters",
      fr: "Texte de la réponse HTTP, limité à 1 900 caractères",
    },
    example: '{"status":"ok"}',
  },
  {
    token: "{http.status}",
    group: "response",
    type: "Number",
    description: {
      en: "Status code of the HTTP reply",
      fr: "Code de statut de la réponse HTTP",
    },
    example: "200",
  },
  {
    token: "{http.ok}",
    group: "response",
    type: "Boolean",
    description: {
      en: "Whether the HTTP request succeeded (2xx codes)",
      fr: "Indique si la requête HTTP a réussi (codes 2xx)",
    },
    example: "true",
  },
  {
    token: "{http.header.NAME}",
    group: "response",
    type: "String",
    description: {
      en: "A header of the HTTP reply, sensitive ones excluded (e.g. {http.header.ETag})",
      fr: "Un en-tête de la réponse HTTP, hors en-têtes sensibles (ex. {http.header.ETag})",
    },
    example: "{http.header.ETag}",
  },
  {
    token: "{discord.read.json.PATH}",
    group: "response",
    type: "String",
    description: {
      en: "A value of the Discord lookup, by path (e.g. {discord.read.json.id})",
      fr: "Une valeur de la lecture Discord, par son chemin (ex. {discord.read.json.id})",
    },
    example: "{discord.read.json.name}",
  },
  {
    token: "{discord.read.json}",
    group: "response",
    type: "String",
    description: {
      en: "The whole result of the Discord lookup, as JSON",
      fr: "Le résultat complet de la lecture Discord, en JSON",
    },
    example: '{"id":"123456789012345678"}',
  },
  {
    token: "{discord.read.count}",
    group: "response",
    type: "Number",
    description: {
      en: "Number of members the Discord lookup counted",
      fr: "Nombre de membres compté par la lecture Discord",
    },
    example: "42",
  },
  {
    token: "{discord.read.found}",
    group: "response",
    type: "Boolean",
    description: {
      en: "Whether the Discord lookup found an exact match",
      fr: "Indique si la lecture Discord a trouvé une correspondance exacte",
    },
    example: "true",
  },
  {
    token: "{var:NAME}",
    group: "variable",
    type: "String",
    description: {
      en: "A variable of this run only",
      fr: "Une variable de cette exécution seulement",
    },
    example: "{var:step_count}",
  },
  {
    token: "{member:NAME}",
    group: "variable",
    type: "String",
    description: {
      en: "A variable saved for each member of the server",
      fr: "Une variable enregistrée pour chaque membre du serveur",
    },
    example: "{member:xp}",
  },
  {
    token: "{user:NAME}",
    group: "variable",
    type: "String",
    description: {
      en: "A variable saved for each Discord user, across servers",
      fr: "Une variable enregistrée pour chaque utilisateur, sur tous les serveurs",
    },
    example: "{user:profile_color}",
  },
  {
    token: "{guild:NAME}",
    group: "variable",
    type: "String",
    description: {
      en: "A variable saved for the server",
      fr: "Une variable enregistrée pour le serveur",
    },
    example: "{guild:ticket_counter}",
  },
  {
    token: "{channel:NAME}",
    group: "variable",
    type: "String",
    description: {
      en: "A variable saved for the channel",
      fr: "Une variable enregistrée pour le salon",
    },
    example: "{channel:topic_count}",
  },
  {
    token: "{message:NAME}",
    group: "variable",
    type: "String",
    description: {
      en: "A variable saved for the message",
      fr: "Une variable enregistrée pour le message",
    },
    example: "{message:reaction_count}",
  },
  {
    token: "{bot:NAME}",
    group: "variable",
    type: "String",
    description: {
      en: "A variable saved for the whole bot, on every server",
      fr: "Une variable enregistrée pour tout le bot, sur tous les serveurs",
    },
    example: "{bot:maintenance_mode}",
  },
  {
    token: "{server:NAME}",
    group: "variable",
    type: "String",
    description: {
      en: "Former name of the server variables: use {guild:NAME} instead",
      fr: "Ancien nom des variables de serveur : utilisez plutôt {guild:NAME}",
    },
    example: "{server:ticket_counter}",
  },
  {
    token: "{now.unix}",
    group: "time",
    type: "Number",
    description: {
      en: "Current time as a Unix timestamp, to put inside <t:…:R>",
      fr: "Heure actuelle en timestamp Unix, à mettre dans <t:…:R>",
    },
    example: "1735689600",
  },
  {
    token: "{event.timestamp}",
    group: "time",
    type: "Number",
    description: {
      en: "Time of the event as a Unix timestamp",
      fr: "Heure de l'événement, en timestamp Unix",
    },
    example: "1735689600",
  },
  {
    token: "{cooldown.until}",
    group: "time",
    type: "String",
    description: {
      en: "Discord countdown to the end of the cooldown",
      fr: "Compte à rebours Discord jusqu'à la fin de l'attente",
    },
    example: "<t:1735689900:R>",
  },
  {
    token: "{cooldown.remaining}",
    group: "time",
    type: "Number",
    description: {
      en: "Seconds left before the end of the cooldown",
      fr: "Secondes restantes avant la fin de l'attente",
    },
    example: "42",
  },
  {
    token: "{cooldown.until.unix}",
    group: "time",
    type: "Number",
    description: {
      en: "End of the cooldown as a Unix timestamp",
      fr: "Fin de l'attente, en timestamp Unix",
    },
    example: "1735689900",
  },
];

/** The entries whose name, group or description holds the query, in one language. */
export function searchPlaceholders(query: string, locale: Locale): readonly PlaceholderEntry[] {
  const wanted = query.trim().toLowerCase();
  return wanted === ""
    ? PLACEHOLDER_ENTRIES
    : PLACEHOLDER_ENTRIES.filter(({ token, group, description }) =>
        [
          token,
          pairText(PLACEHOLDER_GROUP_NAMES[group], locale),
          pairText(description, locale),
        ].some((words) => words.toLowerCase().includes(wanted)),
      );
}

/** What each choice of the "current …" block reads. */
export const CONTEXT_FIELDS: Readonly<Record<string, string>> = {
  user_id: "{user.id}",
  user_mention: "{user}",
  user_tag: "{user.tag}",
  user_avatar: "{user.avatar}",
  user_is_bot: "{user.is_bot}",
  user_created_timestamp: "{user.created_timestamp}",
  channel_id: "{channel.id}",
  channel_name: "{channel.name}",
  channel_type: "{channel.type}",
  channel_topic: "{channel.topic}",
  channel_parent_id: "{channel.parent_id}",
  channel_nsfw: "{channel.nsfw}",
  server_id: "{server.id}",
  message_id: "{message.id}",
  message_content: "{message.content}",
  message_author_mention: "{message.author}",
  message_author_id: "{message.author.id}",
  message_author_name: "{message.author.name}",
  message_author_tag: "{message.author.tag}",
  message_author_avatar: "{message.author.avatar}",
  message_jump_url: "{message.jump_url}",
  reaction_emoji: "{reaction.emoji}",
  reaction_emoji_name: "{reaction.emoji.name}",
  reaction_emoji_id: "{reaction.emoji.id}",
  timestamp: "{event.timestamp}",
};
