/**
 * What each ready-made template is, without its blocks: the editor's dialog and the
 * public template pages share it, and the pages never load Blockly or the blocks
 * (`templates.ts` builds them).
 */

import type { Locale } from "../i18n/locales.ts";
import { type Say, sayIn } from "../lib/say.ts";
import { inEachLocale } from "../i18n/catalog.ts";

export type TemplateId =
  | "welcome"
  | "verification_gate"
  | "levels"
  | "command_levels"
  | "reaction_roles"
  | "role_menu"
  | "moderation"
  | "moderation_commands"
  | "tickets"
  | "dynamic_tickets"
  | "disblock_faq"
  | "automod_shield"
  | "event_invites"
  | "webhook_audit_relay"
  | "stage_host_manager"
  | "smart_drop_formatter"
  | "logic_flow_toolkit"
  | "daily_bag_quest"
  | "temporary_voice";

export interface TemplateField {
  key: string;
  label: string;
  placeholder: string;
  hint: string;
  defaultValue?: string;
  kind?: "channel" | "role";
}

/** A template's description, plan and setup fields. */
export interface TemplateInfo {
  id: TemplateId;
  name: string;
  /** The kind of template, in the reader's language. */
  category: string;
  summary: string;
  highlights: string[];
  /**
   * The plans it can be saved on: "free" uses interactions only and at most 5
   * saved variables; "paid" needs Starter, Pro, Ultra or Max (gateway events).
   */
  plan: "free" | "paid";
  /** The Free template that does the same job over interactions. */
  freeVariant?: TemplateId;
  intents: Array<"members" | "message_content">;
  fields: TemplateField[];
}

const moderatorFields = (say: Say): TemplateField[] => [
  {
    key: "modRoleId",
    label: say("Moderator role ID", "ID du rôle modérateur"),
    placeholder: say(
      "Only members with this role can run mod commands",
      "Seuls les membres qui ont ce rôle peuvent utiliser les commandes de modération",
    ),
    hint: say(
      "Checked with `has role` on every moderation command.",
      "Vérifié avec `a le rôle` à chaque commande de modération.",
    ),
    kind: "role",
  },
  {
    key: "logChannelId",
    label: say("Mod log channel ID", "ID du salon des logs de modération"),
    placeholder: say(
      "Channel ID for moderation audit logs",
      "ID du salon pour les logs de modération",
    ),
    hint: say(
      "Receives rich embed logs for every warning, mute, kick, and auto-delete.",
      "Reçoit un embed pour chaque avertissement, exclusion temporaire, expulsion et suppression automatique.",
    ),
    kind: "channel",
  },
];

/** The names the role menu template offers until its fields are filled. */
export const roleMenuDefaultLabels = (say: Say): string[] => [
  say("Announcements", "Annonces"),
  say("Events", "Événements"),
  say("Giveaways", "Cadeaux"),
];

const buildCatalog = (say: Say): TemplateInfo[] => [
  {
    id: "welcome",
    name: say("Welcome & Goodbye", "Bienvenue et au revoir"),
    category: say("Community", "Communauté"),
    plan: "paid",
    freeVariant: "verification_gate",
    summary: say(
      "Greet new members with an embed card, count arrivals, grant a starter role, and announce departures.",
      "Accueille les nouveaux membres avec un embed, compte les arrivées, donne un rôle de départ et annonce les départs.",
    ),
    highlights: [
      say("Join & leave embeds", "Embeds d'arrivée et de départ"),
      say("Auto starter role", "Rôle de départ automatique"),
      say("Member counter ({server:member_joins})", "Compteur de membres ({server:member_joins})"),
    ],
    intents: ["members"],
    fields: [
      {
        key: "channelId",
        label: say("Welcome channel ID", "ID du salon de bienvenue"),
        placeholder: say(
          "Right-click a channel in Discord → Copy Channel ID",
          "Clic droit sur un salon dans Discord → Copier l'identifiant du salon",
        ),
        hint: say(
          "Used for welcome and goodbye messages.",
          "Utilisé pour les messages de bienvenue et d'au revoir.",
        ),
        kind: "channel",
      },
      {
        key: "roleId",
        label: say("Starter role ID", "ID du rôle de départ"),
        placeholder: say(
          "Server Settings → Roles → Copy Role ID",
          "Paramètres du serveur → Rôles → Copier l'identifiant du rôle",
        ),
        hint: say(
          "Automatically assigned when someone joins.",
          "Donné automatiquement à chaque arrivée.",
        ),
        kind: "role",
      },
    ],
  },
  {
    id: "verification_gate",
    name: say("Verification Gate", "Vérification à l'entrée"),
    category: say("Community", "Communauté"),
    plan: "free",
    summary: say(
      "Post your rules with `/verify-panel`: members click “I accept” to get the member role, and each one is counted.",
      "Publie votre règlement avec `/verify-panel` : les membres cliquent sur « J'accepte » pour obtenir le rôle de membre, et chacun est compté.",
    ),
    highlights: [
      say(
        "Rules embed with an “I accept” button",
        "Embed du règlement avec un bouton « J'accepte »",
      ),
      say("Member role on acceptance", "Rôle de membre à l'acceptation"),
      say(
        "Verified counter ({server:verified_members})",
        "Compteur de membres vérifiés ({server:verified_members})",
      ),
    ],
    intents: [],
    fields: [
      {
        key: "roleId",
        label: say("Member role ID", "ID du rôle de membre"),
        placeholder: say(
          "Server Settings → Roles → Copy Role ID",
          "Paramètres du serveur → Rôles → Copier l'identifiant du rôle",
        ),
        hint: say(
          "Given when a member accepts the rules. The bot's role must sit above it.",
          "Donné quand un membre accepte le règlement. Le rôle du bot doit être placé au-dessus.",
        ),
        kind: "role",
      },
      {
        key: "rules",
        label: say("Rules", "Règlement"),
        placeholder: say(
          "Be kind. No spam. Keep it on topic.",
          "Soyez bienveillants. Pas de spam. Restez dans le sujet.",
        ),
        defaultValue: say(
          "Be kind. No spam. Keep it on topic.",
          "Soyez bienveillants. Pas de spam. Restez dans le sujet.",
        ),
        hint: say(
          "Shown in the panel above the button.",
          "Affiché dans le panneau, au-dessus du bouton.",
        ),
      },
    ],
  },
  {
    id: "levels",
    name: say("Levels & XP", "Niveaux et XP"),
    category: say("Engagement", "Engagement"),
    plan: "paid",
    freeVariant: "command_levels",
    summary: say(
      "Reward community reactions and `/claim-xp` rolls with persistent XP, automatic level-ups, and a `/rank` card.",
      "Récompense les réactions et les tirages `/claim-xp` avec de l'XP conservée, des montées de niveau automatiques et une carte `/rank`.",
    ),
    highlights: [
      say("Reaction & `/claim-xp` XP", "XP par réaction et `/claim-xp`"),
      say("Automatic level-ups at 100 XP", "Montée de niveau automatique à 100 XP"),
      say("`/rank` embed card", "Carte `/rank` en embed"),
    ],
    intents: [],
    fields: [
      {
        key: "channelId",
        label: say("Level-up announcements channel ID", "ID du salon des montées de niveau"),
        placeholder: say(
          "Channel ID for level-up shoutouts",
          "ID du salon pour annoncer les montées de niveau",
        ),
        hint: say(
          "Receives a message whenever a member levels up.",
          "Reçoit un message à chaque montée de niveau d'un membre.",
        ),
        kind: "channel",
      },
    ],
  },
  {
    id: "command_levels",
    name: say("Levels with commands", "Niveaux par commandes"),
    category: say("Engagement", "Engagement"),
    plan: "free",
    summary: say(
      "Members claim 15–30 XP once an hour with `/claim-xp`, level up every 100 XP, and check their `/rank` card.",
      "Les membres réclament 15 à 30 XP une fois par heure avec `/claim-xp`, montent d'un niveau tous les 100 XP et consultent leur carte `/rank`.",
    ),
    highlights: [
      say("`/claim-xp` once an hour", "`/claim-xp` une fois par heure"),
      say("Level-ups at 100 XP", "Montée de niveau à 100 XP"),
      say("`/rank` embed card", "Carte `/rank` en embed"),
    ],
    intents: [],
    fields: [],
  },
  {
    id: "reaction_roles",
    name: say("Reaction Roles", "Rôles par réaction"),
    category: say("Roles", "Rôles"),
    plan: "paid",
    freeVariant: "role_menu",
    summary: say(
      "Post a self-assignable role embed via `/roles-panel` and toggle a role when members add or remove the reaction.",
      "Publie un embed de rôle en libre-service avec `/roles-panel`, puis donne ou retire le rôle quand un membre ajoute ou enlève sa réaction.",
    ),
    highlights: [
      say("`/roles-panel` embed post", "Embed publié par `/roles-panel`"),
      say("Grant role on reaction added", "Rôle donné à l'ajout de la réaction"),
      say("Remove role on reaction removed", "Rôle retiré au retrait de la réaction"),
    ],
    intents: [],
    fields: [
      {
        key: "roleId",
        label: say("Role ID to toggle", "ID du rôle à donner ou retirer"),
        placeholder: say(
          "Role ID given/removed when reacting",
          "ID du rôle donné ou retiré par la réaction",
        ),
        hint: say(
          "Make sure the bot's role sits above this role in Server Settings.",
          "Vérifiez que le rôle du bot est placé au-dessus de ce rôle dans les paramètres du serveur.",
        ),
        kind: "role",
      },
      {
        key: "emoji",
        label: say("Reaction emoji", "Emoji de la réaction"),
        placeholder: "🔔",
        defaultValue: "🔔",
        hint: say(
          "Unicode emoji (like 🔔) or custom emoji written name:id.",
          "Un emoji Unicode (comme 🔔) ou un emoji personnalisé écrit nom:id.",
        ),
      },
      {
        key: "messageId",
        label: say("Panel message ID (optional)", "ID du message du panneau (facultatif)"),
        placeholder: say(
          "Leave blank to match any message",
          "Laissez vide pour accepter n'importe quel message",
        ),
        hint: say(
          "Paste the message ID after running `/roles-panel` to lock triggers to that message.",
          "Collez l'ID du message après `/roles-panel` pour limiter les déclencheurs à ce message.",
        ),
      },
    ],
  },
  {
    id: "role_menu",
    name: say("Role Menu", "Menu de rôles"),
    category: say("Roles", "Rôles"),
    plan: "free",
    summary: say(
      "Post a `/roles-panel` with a select menu of three roles: picking a role gives it, picking it again removes it.",
      "Publie un `/roles-panel` avec un menu de trois rôles : en choisir un le donne, le choisir encore le retire.",
    ),
    highlights: [
      say("`/roles-panel` embed with a role menu", "Embed `/roles-panel` avec un menu de rôles"),
      say("Pick to add, pick again to remove", "Un choix pour ajouter, un autre pour retirer"),
      say("Private confirmation for each change", "Confirmation privée à chaque changement"),
    ],
    intents: [],
    fields: [1, 2, 3].flatMap((n) => [
      {
        key: `role${n}`,
        label: say("Role {n} ID", "ID du rôle {n}", { n }),
        placeholder: say(
          "Server Settings → Roles → Copy Role ID",
          "Paramètres du serveur → Rôles → Copier l'identifiant du rôle",
        ),
        hint: say(
          "Make sure the bot's role sits above this role in Server Settings.",
          "Vérifiez que le rôle du bot est placé au-dessus de ce rôle dans les paramètres du serveur.",
        ),
        kind: "role" as const,
      },
      {
        key: `role${n}Label`,
        label: say("Role {n} name in the menu", "Nom du rôle {n} dans le menu", { n }),
        placeholder: roleMenuDefaultLabels(say)[n - 1]!,
        defaultValue: roleMenuDefaultLabels(say)[n - 1]!,
        hint: say("What members see in the menu.", "Ce que les membres voient dans le menu."),
      },
    ]),
  },
  {
    id: "moderation",
    name: say("Moderation", "Modération"),
    category: say("Safety", "Sécurité"),
    plan: "paid",
    freeVariant: "moderation_commands",
    summary: say(
      "Role-gated `/warn`, `/mute`, `/kick` slash commands with saved warnings, audit logs and a keyword auto-moderator.",
      "Commandes `/warn`, `/mute` et `/kick` réservées à un rôle, avec avertissements enregistrés, journal d'audit et modération automatique par mot-clé.",
    ),
    highlights: [
      "`/warn`, `/mute` (10m) & `/kick`",
      say(
        "Timeout at 3 warnings, `/warnings` & `/unwarn`",
        "Exclusion temporaire au 3e avertissement, `/warnings` et `/unwarn`",
      ),
      say("Rich mod-log channel embed", "Embed détaillé dans le salon des logs"),
      say(
        "Auto-delete & DM on filtered words",
        "Suppression automatique et MP sur les mots filtrés",
      ),
    ],
    intents: ["message_content"],
    fields: [
      ...moderatorFields(say),
      {
        key: "blockedWord",
        label: say("Auto-mod blocked word", "Mot bloqué par la modération automatique"),
        placeholder: "spamlink",
        defaultValue: "spamlink",
        hint: say(
          "Messages containing this word are deleted automatically.",
          "Les messages qui contiennent ce mot sont supprimés automatiquement.",
        ),
      },
    ],
  },
  {
    id: "moderation_commands",
    name: say("Moderation Commands", "Commandes de modération"),
    category: say("Safety", "Sécurité"),
    plan: "free",
    summary: say(
      "Role-gated `/warn`, `/mute` and `/kick` slash commands with saved warnings and a rich mod log.",
      "Commandes `/warn`, `/mute` et `/kick` réservées à un rôle, avec avertissements enregistrés et un journal de modération détaillé.",
    ),
    highlights: [
      "`/warn`, `/mute` (10m) & `/kick`",
      say(
        "Timeout at 3 warnings, `/warnings` & `/unwarn`",
        "Exclusion temporaire au 3e avertissement, `/warnings` et `/unwarn`",
      ),
      say("Rich mod-log channel embed", "Embed détaillé dans le salon des logs"),
      say("Moderator role check", "Vérification du rôle modérateur"),
    ],
    intents: [],
    fields: moderatorFields(say),
  },
  {
    id: "tickets",
    name: say("Support Tickets", "Tickets de support"),
    category: say("Support", "Support"),
    plan: "free",
    summary: say(
      "Post an interactive `/ticket-panel` dropdown, log numbered tickets to a staff queue, and manage Claim / Close buttons.",
      "Publie un menu `/ticket-panel`, envoie des tickets numérotés à l'équipe et gère les boutons Prendre en charge et Fermer.",
    ),
    highlights: [
      say("Category select menu panel", "Panneau avec menu de catégories"),
      say(
        "Numbered staff queue (`{server:ticket_count}`)",
        "File de tickets numérotés pour l'équipe (`{server:ticket_count}`)",
      ),
      say(
        "Live Claim & Close button updates",
        "Boutons Prendre en charge et Fermer mis à jour en direct",
      ),
    ],
    intents: [],
    fields: [
      {
        key: "staffChannelId",
        label: say("Staff queue channel ID", "ID du salon de l'équipe"),
        placeholder: say(
          "Private staff channel ID where new tickets appear",
          "ID du salon privé de l'équipe où arrivent les tickets",
        ),
        hint: say(
          "Receives ticket cards with Claim and Close buttons.",
          "Reçoit les tickets avec leurs boutons Prendre en charge et Fermer.",
        ),
        kind: "channel",
      },
      {
        key: "staffRoleId",
        label: say("Staff role ID", "ID du rôle de l'équipe"),
        placeholder: say(
          "Role ID allowed to claim/close tickets",
          "ID du rôle autorisé à prendre en charge et fermer les tickets",
        ),
        hint: say(
          "Checked when clicking Claim or Close, and when posting `/ticket-panel`.",
          "Vérifié au clic sur Prendre en charge ou Fermer, et à la publication de `/ticket-panel`.",
        ),
        kind: "role",
      },
    ],
  },
  {
    id: "dynamic_tickets",
    name: say("Dynamic Tickets (Auto-Channel)", "Tickets dynamiques (salon automatique)"),
    category: say("Support", "Support"),
    plan: "free",
    summary: say(
      "Spawns a private ticket channel per request, hidden from everyone but the member and your staff, with one-click close.",
      "Crée un salon privé par demande, caché à tous sauf au membre et à votre équipe, avec une fermeture en un clic.",
    ),
    highlights: [
      say("/ticket command", "Commande /ticket"),
      say(
        "create_channel + permissions that hide it from @everyone",
        "create_channel + permissions qui le cachent à @everyone",
      ),
      say("{created.channel.id} chaining", "Enchaînement avec {created.channel.id}"),
    ],
    intents: [],
    fields: [
      {
        key: "categoryId",
        label: say("Tickets category ID (optional)", "ID de la catégorie des tickets (facultatif)"),
        placeholder: say(
          "Leave blank or paste a category ID",
          "Laissez vide ou collez l'ID d'une catégorie",
        ),
        hint: say(
          "New ticket channels will be placed inside this category when set.",
          "Les nouveaux salons de ticket sont rangés dans cette catégorie si elle est indiquée.",
        ),
        kind: "channel",
      },
      {
        key: "staffRoleId",
        label: say("Staff role ID", "ID du rôle de l'équipe"),
        placeholder: say("Pick staff role", "Choisissez le rôle de l'équipe"),
        hint: say(
          "Allowed to view and reply in created ticket channels.",
          "Peut voir les salons de ticket créés et y répondre.",
        ),
        kind: "role",
      },
      {
        key: "botRoleId",
        label: say("Bot role ID", "ID du rôle du bot"),
        placeholder: say(
          "Pick the role named after your bot",
          "Choisissez le rôle qui porte le nom de votre bot",
        ),
        hint: say(
          "A role your bot has. Ticket channels are hidden from everyone else, so the bot needs it to post in them and close them.",
          "Un rôle que votre bot possède. Les salons de tickets sont cachés à tous les autres : le bot en a besoin pour y écrire et les fermer.",
        ),
        kind: "role",
      },
    ],
  },
  {
    id: "disblock_faq",
    name: say("Disblock FAQ", "FAQ Disblock"),
    category: say("Support", "Support"),
    plan: "free",
    summary: say(
      "An HTTP-only community helper with `/help`, `/docs`, `/status` and `/report` commands that point members to the right Disblock support resource.",
      "Une aide pour la communauté sans connexion à la passerelle : `/help`, `/docs`, `/status` et `/report` mènent les membres à la bonne ressource Disblock.",
    ),
    highlights: [
      say("Four private slash-command answers", "Quatre réponses privées à des commandes slash"),
      say(
        "English and French documentation links",
        "Liens vers la documentation en français et en anglais",
      ),
      say(
        "No gateway session or privileged intents",
        "Ni session passerelle ni intents privilégiés",
      ),
    ],
    intents: [],
    fields: [
      {
        key: "docsUrl",
        label: say("English documentation URL", "URL de la documentation en anglais"),
        placeholder: "https://disblock.org/docs/getting-started",
        defaultValue: "https://disblock.org/docs/getting-started",
        hint: say(
          "The public English getting-started guide used by `/docs` and `/help`.",
          "Le guide de démarrage public en anglais utilisé par `/docs` et `/help`.",
        ),
      },
      {
        key: "docsUrlFr",
        label: say("French documentation URL", "URL de la documentation en français"),
        placeholder: "https://disblock.org/fr/docs/getting-started",
        defaultValue: "https://disblock.org/fr/docs/getting-started",
        hint: say(
          "The public French getting-started guide used by `/docs` and `/help`.",
          "Le guide de démarrage public en français utilisé par `/docs` et `/help`.",
        ),
      },
      {
        key: "statusUrl",
        label: say("Status page URL", "URL de la page d'état"),
        placeholder: "https://disblock.betteruptime.com/",
        defaultValue: "https://disblock.betteruptime.com/",
        hint: say(
          "The public hosted status page used by `/status`.",
          "La page d'état publique utilisée par `/status`.",
        ),
      },
      {
        key: "reportChannelId",
        label: say("Bug reports channel ID", "ID du salon des rapports de bugs"),
        placeholder: say(
          "Right-click #bug-reports in Discord → Copy Channel ID",
          "Clic droit sur #bug-reports dans Discord → Copier l'identifiant du salon",
        ),
        hint: say(
          "`/report` sends members to this channel. It must be visible to community members.",
          "`/report` envoie les membres vers ce salon. Il doit être visible par la communauté.",
        ),
        kind: "channel",
      },
    ],
  },
  {
    id: "automod_shield",
    name: say("AutoMod & Voice Shield", "AutoMod et protection vocale"),
    category: say("Safety", "Sécurité"),
    plan: "paid",
    summary: say(
      "Deploys a keyword AutoMod rule, logs rule triggers, and disconnects disruptive voice users.",
      "Installe une règle AutoMod par mots-clés, note ses déclenchements et déconnecte du vocal les membres perturbateurs.",
    ),
    highlights: [
      "create_automod_rule",
      say("AutoMod execution trigger", "Déclencheur d'exécution AutoMod"),
      say("/vckick voice disconnect", "Déconnexion vocale avec /vckick"),
    ],
    intents: [],
    fields: [
      {
        key: "blockedWords",
        label: say(
          "Blocked keywords (comma-separated)",
          "Mots-clés bloqués (séparés par des virgules)",
        ),
        placeholder: say("free nitro, scam link", "nitro gratuit, lien d'arnaque"),
        hint: say(
          "Used to create the Discord AutoMod keyword rule.",
          "Utilisés pour créer la règle AutoMod de Discord.",
        ),
        defaultValue: say("free nitro, scam link", "nitro gratuit, lien d'arnaque"),
      },
      {
        key: "alertChannelId",
        label: say("Alert channel ID", "ID du salon d'alerte"),
        placeholder: say("Pick alert channel", "Choisissez le salon d'alerte"),
        hint: say(
          "Receives AutoMod alerts and rule execution logs.",
          "Reçoit les alertes AutoMod et les exécutions de la règle.",
        ),
        kind: "channel",
      },
    ],
  },
  {
    id: "event_invites",
    name: say("Events & Invite Hub", "Événements et invitations"),
    category: say("Community", "Communauté"),
    plan: "paid",
    summary: say(
      "Schedules an external server event, generates an invite link, and logs deleted invites.",
      "Programme un événement externe du serveur, crée un lien d'invitation et note les invitations supprimées.",
    ),
    highlights: [
      "create_scheduled_event",
      "create_invite + {created.invite.url}",
      say("invite_delete log", "Suivi des invitations supprimées"),
    ],
    intents: [],
    fields: [
      {
        key: "inviteChannelId",
        label: say("Invite target channel ID", "ID du salon de l'invitation"),
        placeholder: say(
          "Pick welcome or general channel",
          "Choisissez le salon de bienvenue ou général",
        ),
        hint: say("Channel linked to generated invites.", "Salon visé par les invitations créées."),
        kind: "channel",
      },
      {
        key: "logChannelId",
        label: say("Announcement / log channel ID", "ID du salon d'annonces ou de logs"),
        placeholder: say("Pick log channel", "Choisissez le salon de logs"),
        hint: say(
          "Receives event announcements and invite deletion notices.",
          "Reçoit les annonces d'événements et les suppressions d'invitations.",
        ),
        kind: "channel",
      },
    ],
  },
  {
    id: "webhook_audit_relay",
    name: say("Webhook Audit Relay", "Relais d'audit par webhook"),
    category: say("Moderation", "Modération"),
    plan: "paid",
    summary: say(
      "Provision a custom-persona webhook and stream server audit log entries & webhook alerts in real time.",
      "Crée un webhook à l'identité personnalisée et relaie en temps réel le journal d'audit et les alertes de webhooks.",
    ),
    highlights: [
      say(
        "/setup-audit-webhook creates a webhook & tests {created.webhook.id}",
        "/setup-audit-webhook crée un webhook et teste {created.webhook.id}",
      ),
      say(
        "Audit log trigger posts custom embeds via Execute Webhook",
        "Le déclencheur d'audit publie des embeds personnalisés par webhook",
      ),
      say(
        "Alerts moderators whenever channel webhooks are modified",
        "Alerte les modérateurs à chaque modification des webhooks d'un salon",
      ),
    ],
    intents: [],
    fields: [
      {
        key: "logChannelId",
        label: say("Audit log channel", "Salon du journal d'audit"),
        placeholder: say(
          "Log channel ID (or pick from server)",
          "ID du salon de logs (ou choisissez-le dans le serveur)",
        ),
        hint: say(
          "Channel where the relay webhook will be created and alerts sent.",
          "Salon où le webhook de relais est créé et où les alertes sont envoyées.",
        ),
        kind: "channel",
      },
      {
        key: "webhookId",
        label: say("Relay webhook ID", "ID du webhook de relais"),
        placeholder: say(
          "Webhook snowflake ID (run /setup-audit-webhook first)",
          "ID du webhook (lancez d'abord /setup-audit-webhook)",
        ),
        hint: say(
          "Webhook ID used to post audit log entries.",
          "ID du webhook qui publie les entrées du journal d'audit.",
        ),
      },
    ],
  },
  {
    id: "stage_host_manager",
    name: say("Stage Host & Slowmode Sync", "Conférence et mode lent"),
    category: say("Community", "Communauté"),
    plan: "paid",
    summary: say(
      "Start or end Stage sessions via slash commands while automatically syncing slowmode and live announcements.",
      "Démarre ou termine une conférence avec des commandes, et ajuste en même temps le mode lent et les annonces.",
    ),
    highlights: [
      say(
        "/stage-start opens the Stage and sets companion chat slowmode",
        "/stage-start ouvre la conférence et active le mode lent du salon associé",
      ),
      say(
        "/stage-end closes the Stage and clears chat slowmode",
        "/stage-end ferme la conférence et retire le mode lent",
      ),
      say(
        "Broadcasts an embed when any Stage instance starts",
        "Publie un embed au début de chaque conférence",
      ),
    ],
    intents: [],
    fields: [
      {
        key: "stageChannelId",
        label: say("Stage channel", "Salon de conférence"),
        placeholder: say(
          "Stage channel ID (or pick from server)",
          "ID du salon de conférence (ou choisissez-le dans le serveur)",
        ),
        hint: say(
          "Stage channel where live instances are started and stopped.",
          "Salon où les conférences sont démarrées et terminées.",
        ),
        kind: "channel",
      },
      {
        key: "announceChannelId",
        label: say("Companion text channel", "Salon textuel associé"),
        placeholder: say("Announcement/chat channel ID", "ID du salon d'annonces ou de discussion"),
        hint: say(
          "Text channel whose slowmode/topic syncs and receives Stage announcements.",
          "Salon textuel dont le mode lent et le sujet sont ajustés et qui reçoit les annonces.",
        ),
        kind: "channel",
      },
    ],
  },
  {
    id: "smart_drop_formatter",
    name: say("Smart Drop & Text Toolkit", "Cadeaux éclair et outils de texte"),
    category: say("Community", "Communauté"),
    plan: "free",
    summary: say(
      "Run timed giveaway drops with random rarity tiers, live Discord countdowns, and smart text formatting.",
      "Lance des cadeaux limités dans le temps, avec une rareté au hasard, un compte à rebours Discord en direct et une mise en forme du texte.",
    ),
    highlights: [
      say(
        "/drop cleans prize text, picks a random rarity tier & posts a <t:UNIX:R> countdown",
        "/drop nettoie le nom du lot, tire une rareté au hasard et publie un compte à rebours <t:UNIX:R>",
      ),
      say(
        "/shout replaces spaces, counts characters, and detects urgent prefixes",
        "/shout remplace les espaces, compte les caractères et repère les préfixes urgents",
      ),
      say(
        "Showcases bold/code/spoiler Markdown & dynamic timestamps in Preview",
        "Montre le gras, le code, les spoilers Markdown et les dates dynamiques dans l'aperçu",
      ),
    ],
    intents: [],
    fields: [
      {
        key: "announceChannelId",
        label: say("Drop channel", "Salon des cadeaux"),
        placeholder: say(
          "Channel ID (or pick from server)",
          "ID du salon (ou choisissez-le dans le serveur)",
        ),
        hint: say(
          "Channel where formatted giveaway drops will be posted.",
          "Salon où les cadeaux sont publiés.",
        ),
        kind: "channel",
      },
    ],
  },
  {
    id: "logic_flow_toolkit",
    name: say("Loops, Lists & Tiered Logic", "Boucles, listes et conditions"),
    category: say("Engagement", "Engagement"),
    plan: "free",
    summary: say(
      "Format comma-separated checklists with for-each loops, skip/stop iterations via continue/break, and score member ranks with else-if.",
      "Met en forme des listes séparées par des virgules avec des boucles « pour chaque », saute ou arrête des tours avec continue et break, et classe les membres avec des « sinon si ».",
    ),
    highlights: [
      say(
        "/checklist uses for_each, coalesce, is_empty, ternary, repeat, continue, and break",
        "/checklist utilise for_each, coalesce, is_empty, ternary, repeat, continue et break",
      ),
      say(
        "/rank initializes missing member points via var_exists and branches with else-if",
        "/rank initialise les points absents avec var_exists et choisit le rang avec des « sinon si »",
      ),
      say(
        "Ready to run directly in Simulate with customizable items and bonus options",
        "Prêt à lancer dans Simuler, avec des éléments et un bonus modifiables",
      ),
    ],
    intents: [],
    fields: [],
  },
  {
    id: "daily_bag_quest",
    name: say("Daily Loot, Cooldown & Bag Lists", "Butin du jour, délai et inventaire"),
    category: say("Engagement", "Engagement"),
    plan: "free",
    summary: say(
      "Grant daily random rewards gated by a persistent member cooldown and manage each member's inventory list.",
      "Donne un butin au hasard chaque jour, limité par un délai conservé pour chaque membre, et gère son inventaire.",
    ),
    highlights: [
      say(
        "/daily enforces a persistent 60s member cooldown and appends unique loot via list_append",
        "/daily impose un délai de 60 s par membre et ajoute un butin unique avec list_append",
      ),
      say(
        "/use checks list_contains, removes items with list_remove, or peeks via list_get",
        "/use vérifie list_contains, retire l'objet avec list_remove ou consulte l'inventaire avec list_get",
      ),
      say(
        "Ready to test two consecutive runs in Simulate to watch cooldown feedback live",
        "Lancez deux exécutions de suite dans Simuler pour voir le délai de récupération en direct",
      ),
    ],
    intents: [],
    fields: [],
  },
  {
    id: "temporary_voice",
    name: say("Temporary Voice Channels", "Vocaux temporaires"),
    category: say("Community", "Communauté"),
    plan: "paid",
    summary: say(
      "Members join one voice channel to get their own, deleted as soon as the last person leaves.",
      "Les membres rejoignent un salon vocal pour obtenir le leur, supprimé dès que la dernière personne en sort.",
    ),
    highlights: [
      say(
        "A voice channel named after the member who asks for it",
        "Un salon vocal au nom du membre qui le demande",
      ),
      say(
        "Deleted once empty, even if the bot was offline in between",
        "Supprimé une fois vide, même si le bot était hors ligne entre-temps",
      ),
      say(
        "A welcome message in the channel's own chat",
        "Un message d'accueil dans le chat du salon",
      ),
    ],
    intents: [],
    fields: [
      {
        key: "lobbyChannelId",
        label: say("Voice channel to join", "Salon vocal à rejoindre"),
        placeholder: say(
          "Voice channel ID (or pick from server)",
          "ID du salon vocal (ou choisissez-le dans le serveur)",
        ),
        hint: say(
          "Members who join it get a voice channel of their own.",
          "Les membres qui le rejoignent obtiennent un salon vocal à eux.",
        ),
        kind: "channel",
      },
      {
        key: "categoryId",
        label: say(
          "Category of the new channels (optional)",
          "Catégorie des nouveaux salons (facultatif)",
        ),
        placeholder: say(
          "Leave blank or paste a category ID",
          "Laissez vide ou collez l'ID d'une catégorie",
        ),
        hint: say(
          "Voice channels are created in this category when set.",
          "Les salons vocaux sont créés dans cette catégorie si elle est choisie.",
        ),
        kind: "channel",
      },
    ],
  },
];

/** Every template's description in `locale`, always in the same order. */
export const templateCatalog: (locale: Locale) => TemplateInfo[] = inEachLocale((locale) =>
  buildCatalog(sayIn(locale)),
);

/** Every template's id, in the catalog's order. */
export const TEMPLATE_IDS: readonly TemplateId[] = templateCatalog("en").map(
  (template) => template.id,
);

export function isTemplateId(value: string): value is TemplateId {
  return (TEMPLATE_IDS as readonly string[]).includes(value);
}

/** A template's address on the public site: `role_menu` → `role-menu`. */
export function templateSlug(id: TemplateId): string {
  return id.replaceAll("_", "-");
}

/** The template at `/templates/<slug>` in `locale`, or null. */
export function templateBySlug(slug: string, locale: Locale): TemplateInfo | null {
  return templateCatalog(locale).find((template) => templateSlug(template.id) === slug) ?? null;
}

/** The template with `id`, in `locale`. */
export function templateInfo(id: TemplateId, locale: Locale): TemplateInfo {
  const template = templateCatalog(locale).find((item) => item.id === id);
  if (!template) {
    throw new Error(`Unknown template "${id}"`);
  }
  return template;
}

/** The Starter+ template a Free one stands in for, in `locale`, or null. */
export function paidOriginal(id: TemplateId, locale: Locale): TemplateInfo | null {
  return templateCatalog(locale).find((template) => template.freeVariant === id) ?? null;
}
