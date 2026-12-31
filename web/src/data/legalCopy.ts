/** The legal notice, privacy policy and terms, in each language. */
import type { LegalPageKind } from "./publicRoutes.ts";
import { type SourceCopy } from "../i18n/catalog.ts";

export interface LegalDocumentCopy {
  seoTitle: string;
  seoDescription: string;
  title: string;
  updatedLabel: string;
  intro: string;
  sections: Array<{
    heading: string;
    paragraphs: string[];
    bullets?: string[];
  }>;
}

export interface LegalCopy {
  /** Names the links between the three documents. */
  documentsNav: string;
  /** The privacy policy's last section, shown with the contact address once there is one. */
  privacyContact: { heading: string; text: string };
  legal: LegalDocumentCopy;
  privacy: LegalDocumentCopy;
  terms: LegalDocumentCopy;
}

/** When each legal document last changed, as its "last updated" line says. */
export const LEGAL_UPDATED: Record<LegalPageKind, string> = {
  legal: "2026-12-31",
  privacy: "2026-12-31",
  terms: "2026-12-31",
};

export const LEGAL_COPY: SourceCopy<LegalCopy> = {
  en: {
    documentsNav: "Legal documents",
    privacyContact: {
      heading: "6. Contact",
      text: "To access, correct, delete or move your data, or to object to its use, write to us:",
    },
    legal: {
      seoTitle: "Legal Notice — Disblock",
      seoDescription: "Publisher and hosting information for Disblock.",
      title: "Legal Notice",
      updatedLabel: "Last updated December 28, 2026",
      intro: "This page identifies the publisher and technical hosts of Disblock.",
      sections: [
        {
          heading: "Service and intellectual property",
          paragraphs: [
            "Disblock is a visual Discord bot builder and hosting service. Unless otherwise stated, its software, interface, text, and visual elements are protected and may not be reused without permission.",
          ],
        },
      ],
    },
    privacy: {
      seoTitle: "Privacy Policy — Disblock",
      seoDescription:
        "How Disblock handles Discord sign-in data, encrypted bot tokens, execution logs, and bot variables.",
      title: "Privacy Policy",
      updatedLabel: "Beta notice — Last updated December 31, 2026",
      intro:
        "Disblock stores only the minimum data needed to authenticate your Discord account, host your Discord bots, and execute the block programs you configure.",
      sections: [
        {
          heading: "1. Data we collect and store",
          paragraphs: [
            "When you use Disblock, we process only the data required to run the service:",
          ],
          bullets: [
            "Discord account identity (identify scope only): your Discord user ID, username, and avatar hash.",
            "Session authentication: an HTTP-only session cookie (disblock_session) valid for 30 days. Only a SHA-256 hash of the session token is stored in our database.",
            "API access: the personal tokens you create and the applications you authorize, with their permissions, the bots they reach, and when they were last used. Only SHA-256 hashes of the tokens are stored.",
            "Outgoing webhooks: the addresses you ask us to call, their encrypted signing secret, and what was sent to them, kept for 30 days. What an event contains, including error messages of your bot, goes to the address you chose.",
            "Bot configuration: your bot's Discord application ID, name, avatar, block editor workspace, the draft of changes you have not saved yet, compiled program, and your bot token encrypted with AES-256-GCM bound to the bot ID.",
            "Bot runtime state: execution history entries (trigger name, success/error status, duration) and any persistent member or server variables written by your bot's blocks. When your bot warns a member: the Discord IDs of the server, of the member and of the moderator, the reason they wrote and the date. While a question to confirm or a list in pages waits for a click: the Discord ID of the person who ran the command, and what that command needs to go on (its options, its target, the content of the list). When your blocks react to voice: the Discord IDs of the members connected to voice and of their channels. When they create a temporary voice channel: its Discord ID, and its name until Discord confirms that it exists.",
            "Cloud images: the images you import, with the name, size, dimensions and SHA-256 hash of each. Metadata such as the place or camera of a photo is removed before they are stored.",
          ],
        },
        {
          heading: "2. How bot tokens and Discord events are handled",
          paragraphs: [
            "Bot tokens are encrypted at rest with AES-256-GCM and are never returned to the browser after submission. Disblock connects to Discord using only the gateway intents required by your saved blocks and ignores events your bot does not handle.",
          ],
        },
        {
          heading: "3. Retention and deletion",
          paragraphs: [
            "Expired sessions and bot execution history older than 30 days are automatically deleted. What waits for a click can no longer be used after 15 minutes, and is then deleted within a few hours. Who is in voice is replaced as members move, and deleted about a day after your bot stops. The record of a temporary voice channel is deleted with the channel. Removing a bot from its Settings page immediately stops its runtime connection, removes its slash commands from Discord, and deletes the bot record, its execution history, its stored variables and the warnings given through it from our database. Warnings are kept until then, or until your blocks erase them. A Cloud image you delete, and every image of a deleted account, is erased from our storage within a few hours; signed links already issued to you expire on their own.",
          ],
        },
        {
          heading: "4. Hosting, processors & international transfers",
          paragraphs: [
            "Disblock's web interface is delivered worldwide by Cloudflare. Its API, bot runtime, and PostgreSQL database run in the eastern United States, on Fly.io (Ashburn, Virginia) and Neon (Ohio), close to Discord's infrastructure so bots answer quickly everywhere. Errors and performance data, including session replays of the web app, go to Sentry; privacy-first product analytics and campaign/referral attribution are processed on PostHog EU Cloud (Frankfurt) without advertising cookies; payments are handled by Stripe. Data is exchanged with the Discord API only to authenticate you and run your bots. Your Cloud images are stored by Cloudflare (R2).",
            "Personal data of users in the European Economic Area, the United Kingdom, and Switzerland is therefore transferred to the United States. These transfers rely on the EU–U.S. Data Privacy Framework where the provider is certified, and otherwise on the European Commission's Standard Contractual Clauses included in each provider's data processing agreement.",
          ],
        },
        {
          heading: "5. Purposes, legal bases, and your rights",
          paragraphs: [
            "We process account and bot data to perform the service you request; limited security and operational logs may also be processed for our legitimate interest in protecting the service. Billing data is processed by Stripe to perform the subscription contract.",
            "You can download your data or delete your account from Account & data. We answer rights requests within the applicable legal timeframe and you may complain to the competent supervisory authority.",
          ],
        },
      ],
    },
    terms: {
      seoTitle: "Terms of Service & Sale — Disblock",
      seoDescription:
        "Terms governing your use of Disblock's visual Discord bot builder and 24/7 beta hosting.",
      title: "Terms of Service and Sale",
      updatedLabel: "Beta notice — Last updated December 31, 2026",
      intro:
        "By signing in to Disblock and connecting a Discord bot, you agree to the terms below covering the beta service.",
      sections: [
        {
          heading: "1. Service scope and beta status",
          paragraphs: [
            "Disblock is currently provided in beta. Each bot runs on a plan: Free (up to 3 Free bots per account, interactions only) or a paid plan, Nano, Starter, Pro, Ultra or Max. The limits of each plan are listed on the pricing page and in the documentation, and are enforced by the service. Features, limits, and prices may evolve before commercial launch.",
          ],
        },
        {
          heading: "2. Your responsibilities and Discord compliance",
          paragraphs: [
            "You are solely responsible for the bots you connect and the block programs you publish. You must comply with Discord's Terms of Service and Developer Policy, and only connect bot applications you own or are authorized to manage.",
          ],
          bullets: [
            "Do not use Disblock for spam, automated abuse, harassment, or unauthorized data collection.",
            "Do not attempt to bypass rate limits, security boundaries, or runtime resource protections.",
          ],
        },
        {
          heading: "3. Slash command management",
          paragraphs: [
            "When you connect a bot token and save blocks, Disblock manages that bot's registered slash commands on Discord to match your block workspace. Removing the bot from Disblock clears those Disblock-managed slash commands.",
          ],
        },
        {
          heading: "4. Availability and termination",
          paragraphs: [
            "We aim for continuous 24/7 operation, but beta hosting is provided as-is without a formal SLA. We may suspend bots or accounts that violate these terms or threaten platform stability, and you can disconnect and remove your bots at any time.",
          ],
        },
        {
          heading: "5. Paid plans, credits, price, and cancellation",
          paragraphs: [
            "Nano, Starter, Pro, Ultra and Max are sold per bot through Stripe Checkout, monthly or yearly. The applicable price, taxes, renewal interval, and payment terms are shown before you place an order and in the Stripe customer portal. Changing plan, managing and cancelling a subscription are available from the bot's Billing page; a cancelled subscription stays active until the end of the paid period.",
            "Bots on the Free plan add “Made with Disblock”, with the Disblock icon, as the footer of the last embed of each message they send, unless that embed has a footer of its own, and as a last line of small text, without the icon, in each message made with layout blocks; other messages are not changed. Disblock also adds “Made by Disblock”, with a link to disblock.org, to the description of their Discord application, which Discord shows as the bot's bio, and sets it as their status. Nano, Starter, Pro, Ultra and Max remove these mentions for as long as the bot's subscription is active.",
            "Credits are prepaid top-ups of €5, €10 or €20 bought through Stripe Checkout for your account. They are spent only when one of your bots passes the DCU its plan includes for the month, 1,000 DCU at a time, at the price shown on the pricing page. Nothing is billed after the fact: without credits, a bot stops at its limit until the next month.",
            "Consumer rights, including withdrawal rights where applicable, are not limited by these terms.",
          ],
        },
      ],
    },
  },
  fr: {
    documentsNav: "Documents légaux",
    privacyContact: {
      heading: "6. Contact",
      text: "Pour consulter, corriger, supprimer ou transférer vos données, ou vous opposer à leur utilisation, écrivez-nous :",
    },
    legal: {
      seoTitle: "Mentions légales — Disblock",
      seoDescription: "Éditeur et hébergement de Disblock.",
      title: "Mentions légales",
      updatedLabel: "Dernière mise à jour le 28 décembre 2026",
      intro: "Cette page identifie l'éditeur et les hébergeurs techniques de Disblock.",
      sections: [
        {
          heading: "Service et propriété intellectuelle",
          paragraphs: [
            "Disblock est un service de création visuelle et d'hébergement de bots Discord. Sauf indication contraire, son logiciel, son interface, ses textes et ses éléments visuels sont protégés et ne peuvent être réutilisés sans autorisation.",
          ],
        },
      ],
    },
    privacy: {
      seoTitle: "Politique de confidentialité — Disblock",
      seoDescription:
        "Comment Disblock traite les données de connexion Discord, les tokens chiffrés, les journaux d'exécution et les variables des bots.",
      title: "Politique de confidentialité",
      updatedLabel: "Version bêta — Dernière mise à jour le 31 décembre 2026",
      intro:
        "Disblock ne conserve que les données strictement nécessaires pour authentifier votre compte Discord, héberger vos bots et exécuter les programmes que vous assemblez en blocs.",
      sections: [
        {
          heading: "1. Données collectées et stockées",
          paragraphs: [
            "Lors de l'utilisation de Disblock, seules les informations indispensables au fonctionnement du service sont traitées :",
          ],
          bullets: [
            "Identité Discord (scope identify uniquement) : identifiant Discord, nom d'utilisateur et hash d'avatar.",
            "Session d'authentification : cookie HTTP-only (disblock_session) valable 30 jours. Seule l'empreinte SHA-256 du jeton de session est enregistrée en base.",
            "Accès à l'API : les jetons personnels que vous créez et les applications que vous autorisez, avec leurs permissions, les bots concernés et leur dernière utilisation. Seules les empreintes SHA-256 des jetons sont enregistrées.",
            "Webhooks sortants : les adresses que vous nous demandez d'appeler, leur secret de signature chiffré et ce qui leur a été envoyé, gardé 30 jours. Le contenu d'un événement, dont les messages d'erreur de votre bot, part vers l'adresse que vous avez choisie.",
            "Configuration du bot : identifiant d'application Discord, nom, avatar, espace de blocs, brouillon des modifications pas encore enregistrées, programme compilé et token du bot chiffré en AES-256-GCM lié à l'identifiant du bot.",
            "État d'exécution : journaux d'activité (déclencheur, succès/erreur, durée) et variables persistantes par membre ou par serveur enregistrées par vos blocs. Quand votre bot avertit un membre : les identifiants Discord du serveur, du membre et du modérateur, la raison écrite et la date. Tant qu'une question à confirmer ou une liste par pages attend un clic : l'identifiant Discord de la personne qui a lancé la commande, et ce qu'il faut pour la poursuivre (ses options, sa cible, le contenu de la liste). Quand vos blocs réagissent au vocal : les identifiants Discord des membres connectés en vocal et de leurs salons. Quand ils créent un salon vocal temporaire : son identifiant Discord, et son nom jusqu'à ce que Discord confirme qu'il existe.",
            "Images Cloud : les images que vous importez, avec le nom, le poids, les dimensions et l'empreinte SHA-256 de chacune. Les métadonnées, comme le lieu ou l'appareil d'une photo, sont retirées avant leur stockage.",
          ],
        },
        {
          heading: "2. Protection des tokens et événements Discord",
          paragraphs: [
            "Votre token de bot est chiffré au repos en AES-256-GCM et n'est jamais renvoyé au navigateur après saisie. Disblock ne demande à Discord que les intents Gateway nécessaires à vos blocs et ignore les événements inutilisés.",
          ],
        },
        {
          heading: "3. Durée de conservation et suppression",
          paragraphs: [
            "Les sessions expirées et l'historique d'exécution de plus de 30 jours sont supprimés automatiquement. Ce qui attend un clic n'est plus utilisable après 15 minutes, puis est supprimé dans les heures qui suivent. La liste des membres en vocal est remplacée au fil de leurs mouvements, et supprimée environ un jour après l'arrêt de votre bot. La trace d'un salon vocal temporaire est supprimée avec le salon. La suppression d'un bot depuis ses paramètres déconnecte immédiatement le bot, supprime ses commandes slash sur Discord et efface le bot, ses journaux, ses variables et les avertissements donnés avec lui de notre base. Les avertissements sont gardés jusque-là, ou jusqu'à ce que vos blocs les effacent. Une image Cloud supprimée, comme toutes celles d'un compte supprimé, est effacée de notre stockage dans les heures qui suivent ; les liens signés qui vous ont été remis expirent d'eux-mêmes.",
          ],
        },
        {
          heading: "4. Hébergement, sous-traitants et transferts internationaux",
          paragraphs: [
            "L'interface web est distribuée dans le monde entier par Cloudflare. L'API, le runtime des bots et la base PostgreSQL sont hébergés dans l'est des États-Unis, chez Fly.io (Ashburn, Virginie) et Neon (Ohio), à proximité de l'infrastructure de Discord pour que les bots répondent vite partout. Les erreurs et données de performance, y compris des enregistrements de session de l'application web, sont transmises à Sentry ; la mesure d'audience respectueuse de la vie privée et l'attribution de campagnes/parrainages sont traitées sur PostHog EU Cloud (Francfort) sans cookies publicitaires ; les paiements sont traités par Stripe. Les échanges avec l'API Discord se limitent à votre authentification et à l'exécution de vos bots. Vos images Cloud sont stockées par Cloudflare (R2).",
            "Les données personnelles des utilisateurs de l'Espace économique européen, du Royaume-Uni et de la Suisse sont donc transférées aux États-Unis. Ces transferts reposent sur le cadre de protection des données UE–États-Unis (Data Privacy Framework) lorsque le prestataire y est certifié, et à défaut sur les clauses contractuelles types de la Commission européenne prévues dans l'accord de traitement des données de chaque prestataire.",
          ],
        },
        {
          heading: "5. Finalités, bases légales et vos droits",
          paragraphs: [
            "Les données de compte et de bot sont traitées pour exécuter le service demandé ; des journaux limités de sécurité et d'exploitation peuvent aussi être traités pour notre intérêt légitime à protéger le service. Les données de facturation sont traitées par Stripe pour l'exécution du contrat d'abonnement.",
            "Vous pouvez télécharger vos données ou supprimer votre compte dans « Compte et données ». Une réponse est apportée dans les délais légaux applicables ; vous pouvez saisir l'autorité de contrôle compétente.",
          ],
        },
      ],
    },
    terms: {
      seoTitle: "CGU et CGV — Disblock",
      seoDescription:
        "Conditions applicables à l'utilisation de l'éditeur visuel de bots Discord Disblock et de l'hébergement bêta 24/7.",
      title: "CGU et CGV",
      updatedLabel: "Version bêta — Dernière mise à jour le 31 décembre 2026",
      intro:
        "En vous connectant à Disblock et en reliant un bot Discord, vous acceptez les présentes conditions liées au service en bêta.",
      sections: [
        {
          heading: "1. Périmètre du service et phase bêta",
          paragraphs: [
            "Disblock est actuellement proposé en version bêta. Chaque bot relève d'une offre : Free (jusqu'à 3 bots Free par compte, interactions uniquement) ou une offre payante, Nano, Starter, Pro, Ultra ou Max. Les limites de chaque offre sont indiquées sur la page des tarifs et dans la documentation, et appliquées par le service. Les fonctionnalités, limites et prix pourront évoluer avant le lancement commercial.",
          ],
        },
        {
          heading: "2. Responsabilités et respect des règles Discord",
          paragraphs: [
            "Vous restez seul responsable des bots connectés et des programmes que vous configurez. Vous vous engagez à respecter les Conditions d'utilisation et la Politique développeur de Discord, et à ne connecter que des applications dont vous êtes propriétaire ou administrateur autorisé.",
          ],
          bullets: [
            "N'utilisez pas Disblock pour du spam, du harcèlement, des abus automatisés ou une collecte de données non autorisée.",
            "Ne tentez pas de contourner les limites de débit, les protections de sécurité ou l'isolation du runtime.",
          ],
        },
        {
          heading: "3. Gestion des commandes slash",
          paragraphs: [
            "Dès qu'un token est connecté et sauvegardé, Disblock synchronise les commandes slash du bot sur Discord selon les déclencheurs de votre espace de blocs. Supprimer le bot depuis Disblock efface ces commandes slash sur Discord.",
          ],
        },
        {
          heading: "4. Disponibilité et résiliation",
          paragraphs: [
            "Nous visons une disponibilité 24/7, mais l'hébergement bêta est fourni en l'état sans engagement SLA formel. Nous pouvons suspendre tout bot ou compte en infraction avec ces conditions, et vous pouvez déconnecter et supprimer vos bots à tout moment.",
          ],
        },
        {
          heading: "5. Offres payantes, crédits, prix et résiliation",
          paragraphs: [
            "Les offres Nano, Starter, Pro, Ultra et Max sont souscrites par bot via Stripe Checkout, au mois ou à l'année. Le prix applicable, les taxes, la périodicité de renouvellement et les modalités de paiement sont affichés avant la commande puis dans le portail client Stripe. Le changement d'offre, la gestion et la résiliation de l'abonnement sont disponibles depuis la page Facturation du bot ; un abonnement résilié reste actif jusqu'à la fin de la période payée.",
            "Les bots de l'offre Free ajoutent « Made with Disblock », avec l'icône Disblock, en pied du dernier embed de chaque message qu'ils envoient, sauf si cet embed a son propre pied, et en dernière ligne en petit texte, sans l'icône, de chaque message fait avec des blocs de mise en page ; les autres messages ne sont pas modifiés. Disblock ajoute aussi « Made by Disblock », avec un lien vers disblock.org, à la description de leur application Discord, que Discord affiche comme bio du bot, et en fait leur statut. Nano, Starter, Pro, Ultra et Max retirent ces mentions tant que l'abonnement du bot est actif.",
            "Les crédits sont des recharges prépayées de 5 €, 10 € ou 20 € achetées via Stripe Checkout pour votre compte. Ils ne sont utilisés que lorsqu'un de vos bots dépasse les DCU que son offre inclut pour le mois, par tranches de 1 000 DCU, au prix affiché sur la page des tarifs. Rien n'est facturé après coup : sans crédits, un bot s'arrête à sa limite jusqu'au mois suivant.",
            "Les droits du consommateur, y compris le droit de rétractation lorsqu'il est applicable, ne sont pas limités par les présentes conditions.",
          ],
        },
      ],
    },
  },
};
