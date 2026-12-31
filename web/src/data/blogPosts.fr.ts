/** Les huit articles de lancement du blog en français : chargés uniquement sur les pages du blog en français. */
import type { BlogArticles } from "./blogData.ts";

export const BLOG_POSTS_FR: BlogArticles = {
  "welcome-bot-without-code": {
    title: "Créer un bot de bienvenue Discord sans code",
    summary:
      "Créez un bot de bienvenue Discord visuellement avec Disblock : accueil automatique à l'arrivée en Starter ou sas de vérification gratuit via interactions HTTP.",
    seoTitle: "Bot de bienvenue Discord sans code | Disblock",
    seoDescription:
      "Créez un bot de bienvenue Discord sans coder : messages d'arrivée automatiques et rôle de départ en Starter, ou sas de vérification Free toujours en ligne.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Vous pouvez créer un bot de bienvenue Discord sans écrire de code en assemblant un déclencheur, un message et un bloc de rôle dans Disblock. Pour envoyer un message automatique dès qu'un membre rejoint le serveur, il faut le déclencheur gateway [[trigger:quand un membre arrive]] inclus dans l'offre Starter (3,99 €/mois par bot). Pour rester en Free (0 €), utilisez une commande `/verify-panel` avec un bouton d'acceptation qui fonctionne via les interactions HTTP.",
          },
        ],
      },
      {
        id: "free-vs-pro",
        heading: "Solution Free vs accueil automatique en Starter",
        blocks: [
          {
            type: "p",
            text: "Discord sépare les événements en deux familles : les **interactions** (commandes, boutons, menus) et les **événements gateway** (arrivées de membres, messages, réactions). Sur Disblock, un bot Free fonctionne uniquement via les interactions HTTP : il ne garde aucune session WebSocket ouverte et ne s'endort jamais.",
          },
          {
            type: "table",
            head: ["Approche", "Offre", "Fonctionnement"],
            rows: [
              [
                "[Vérification à l'entrée](templates/verification-gate)",
                "Free (0 €)",
                "Publie le règlement avec `/verify-panel` ; cliquer sur « J'accepte » donne le rôle membre et incrémente `{server:verified_members}`.",
              ],
              [
                "[Bienvenue et au revoir](templates/welcome)",
                "Starter (3,99 €/mois)",
                "Se lance automatiquement sur [[trigger:quand un membre arrive]] et [[trigger:quand un membre part]], attribue un rôle de départ et compte `{server:member_joins}`.",
              ],
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Intent privilégié pour les arrivées",
            text: "Les déclencheurs automatiques d'arrivée et de départ exigent l'intent privilégié **Server Members** dans le portail développeur Discord. Le modèle gratuit [Vérification à l'entrée](templates/verification-gate) n'a besoin d'aucun intent privilégié.",
          },
        ],
      },
      {
        id: "setup-steps",
        heading: "Mettre en place votre accueil en quatre étapes",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Préparer l'embed de bienvenue",
                text: "Composez la carte dans le [Créateur d'embeds](tools/discord-embed-builder) pour vérifier les limites de caractères et la couleur avant d'ouvrir l'éditeur.",
              },
              {
                title: "Choisir le bon modèle",
                text: "Partez de [Vérification à l'entrée](templates/verification-gate) sur un bot Free, ou de [Bienvenue et au revoir](templates/welcome) sur un bot Starter.",
              },
              {
                title: "Renseigner salons, rôles et dates",
                text: "Indiquez vos identifiants de salon et de rôle, ajoutez des dates dynamiques avec le [Générateur de timestamps](tools/discord-timestamp-generator), vérifiez le gras, les titres et les citations dans l'[Aperçu de mise en forme](tools/discord-text-formatting) et consultez [Messages, embeds et placeholders](messages-and-placeholders).",
              },
              {
                title: "Tester dans le simulateur puis enregistrer",
                text: "Lancez le flux dans le simulateur intégré de Disblock, puis cliquez sur Enregistrer. Vos commandes et déclencheurs sont en ligne en quelques secondes.",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Une pile de bienvenue Starter déclenchée à l'arrivée d'un membre.",
            blocks: [
              { kind: "trigger", label: "quand un membre arrive", detail: "Intent Server Members" },
              {
                kind: "action",
                label: "envoyer",
                detail: "Bienvenue {user} sur {server} ! Membre #{server:member_joins}",
                indent: 1,
              },
              { kind: "role", label: "donner le rôle …", detail: "@Membre", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "Pour la version Free, remplacez le déclencheur d'arrivée par [[trigger:quand /… est utilisée]] pour publier un bouton avec [[action:bouton … style bleu ID …]], puis gérez le clic avec [[trigger:quand le bouton … est cliqué]] et [[role:donner le rôle …]]. Consultez [Déclencheurs](triggers) pour voir tous les blocs d'interaction.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "free-watermark",
                question: "Un bot de bienvenue Free affiche-t-il une mention Disblock ?",
                answer: [
                  "Les bots Free ajoutent une discrète mention « Made with Disblock » sous le dernier embed des messages enrichis. Les messages en texte brut restent inchangés, et passer le bot en Nano (1,99 €/mois) retire automatiquement ce pied.",
                ],
              },
              {
                id: "role-hierarchy",
                question: "Pourquoi le bot n'arrive-t-il pas à donner le rôle de départ ?",
                answer: [
                  "Discord empêche un bot d'attribuer un rôle situé au-dessus ou au même niveau que son rôle le plus élevé. Remontez le rôle du bot dans **Paramètres du serveur → Rôles**.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "reaction-roles-vs-select-menu-roles": {
    title: "Rôles par réaction ou par menu déroulant sur Discord",
    summary:
      "Comparez les rôles par réaction et les menus de sélection sur Discord : expérience membre, limites, Free vs Starter et modèle Disblock adapté.",
    seoTitle: "Rôles par réaction vs menu de sélection | Disblock",
    seoDescription:
      "Faut-il choisir les réactions emoji ou les menus déroulants pour attribuer des rôles sur Discord ? Limites, UX et offre Free vs Starter.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Les menus de sélection offrent une meilleure expérience sur la plupart des serveurs : les membres choisissent un rôle nommé dans une liste déroulante, reçoivent une confirmation privée et ne butent jamais sur la limite de 20 réactions par message. Dans Disblock, un menu de rôles tourne en plus sur l'offre Free (0 €) grâce à [[trigger:quand un choix est fait dans le menu …]], alors que les réactions exigent Starter (3,99 €/mois) car [[trigger:quand la réaction … est ajoutée]] est un événement gateway.",
          },
        ],
      },
      {
        id: "side-by-side",
        heading: "Comparaison directe",
        blocks: [
          {
            type: "table",
            head: ["Critère", "Menu de sélection", "Rôles par réaction"],
            rows: [
              [
                "Expérience membre",
                "Liste déroulante avec libellés et descriptions",
                "Clic sur un emoji sous un message",
              ],
              [
                "Choix par message",
                "Jusqu'à 25 options par menu (5 lignes)",
                "Maximum 20 réactions emoji",
              ],
              [
                "Confirmation",
                "Réponse éphémère privée par membre",
                "Compteur public d'emoji modifié",
              ],
              [
                "Offre Disblock",
                "Free (0 €) via [Menu de rôles](templates/role-menu)",
                "Starter (3,99 €/mois) via [Rôles par réaction](templates/reaction-roles)",
              ],
              [
                "Comportement au repos",
                "Ne s'endort jamais (interactions HTTP)",
                "Nécessite une connexion gateway",
              ],
            ],
          },
        ],
      },
      {
        id: "how-both-work",
        heading: "Fonctionnement des deux méthodes dans Disblock",
        blocks: [
          {
            type: "p",
            text: "Avec le modèle gratuit [Menu de rôles](templates/role-menu), une commande `/roles-panel` créée avec [[trigger:quand /… est utilisée]] envoie un embed accompagné d'un bloc [[action:menu de choix ID … indication …]] et de choix [[action:option de menu … valeur …]]. Lorsqu'un membre sélectionne un rôle, [[trigger:quand un choix est fait dans le menu …]] vérifie [[logic:le membre a le rôle …]] dans [[logic:si …]], ajoute ou retire le rôle avec [[role:donner le rôle …]] ou [[role:retirer le rôle …]], puis répond en mode éphémère avec [[action:répondre …]].",
          },
          {
            type: "blocks",
            caption: "Menu de rôles Free avec bascule automatique et réponse éphémère.",
            blocks: [
              {
                kind: "trigger",
                label: "quand un choix est fait dans le menu …",
                detail: "roles_menu",
              },
              { kind: "logic", label: "si …", detail: "le membre a le rôle {selected}", indent: 1 },
              { kind: "role", label: "retirer le rôle …", detail: "{selected}", indent: 2 },
              { kind: "action", label: "répondre …", detail: "Rôle retiré (éphémère)", indent: 2 },
            ],
          },
          {
            type: "p",
            text: "Avec le modèle Starter [Rôles par réaction](templates/reaction-roles), deux déclencheurs gateway — [[trigger:quand la réaction … est ajoutée]] et [[trigger:quand la réaction … est retirée]] — surveillent un message et mettent le rôle à jour automatiquement. Lisez [Déclencheurs](triggers) pour distinguer interactions et événements.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "when-reaction-roles",
                question: "Dans quel cas garder les rôles par réaction ?",
                answer: [
                  "Les réactions restent pratiques pour un emoji unique sous une annonce ou un règlement, si votre bot est déjà sur Starter (3,99 €/mois) pour d'autres événements gateway.",
                ],
              },
              {
                id: "multiple-menus",
                question: "Puis-je créer plusieurs menus de rôles sur un bot Free ?",
                answer: [
                  "Oui. Disblock n'impose aucune limite sur le nombre de commandes slash, boutons ou menus d'un bot Free : donnez simplement un ID distinct à chaque menu.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-levels-system": {
    title: "Créer un système de niveaux et d'XP sur Discord",
    summary:
      "Mettez en place XP persistante, cooldowns et cartes /rank dans Disblock : par commandes en Free ou par réactions en Starter.",
    seoTitle: "Système de niveaux et XP Discord | Disblock",
    seoDescription:
      "Créez un bot de niveaux et d'XP Discord sans code : XP par commandes sur l'offre Free de Disblock ou XP automatique par réactions en Starter.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Un système de niveaux Discord enregistre un compteur d'XP et un niveau par membre, protégés par un cooldown pour éviter le spam. Sur Disblock Free (0 €), les membres utilisent `/claim-xp` et `/rank` dans la limite des 5 variables sauvegardées grâce à [Niveaux par commandes](templates/command-levels). En Starter (3,99 €/mois), [Niveaux et XP](templates/levels) ajoute le gain d'XP automatique sur les réactions.",
          },
        ],
      },
      {
        id: "variables-and-cooldowns",
        heading: "Variables, cooldowns et limites Free vs Starter",
        blocks: [
          {
            type: "p",
            text: "Chaque bot Free dispose de **5 variables sauvegardées** et de **1 000 DCU par mois** (une commande ou un clic en utilise un), ce qui suffit pour un système complet par commandes (`xp` et `level` par membre). L'offre Starter (3,99 €/mois) passe à **10 000 DCU par mois** et **100 variables sauvegardées**, et active les déclencheurs gateway comme [[trigger:quand la réaction … est ajoutée]] et [[trigger:quand un message est posté]].",
          },
          {
            type: "callout",
            tone: "tip",
            title: "Stockage par membre intégré",
            text: "Les variables de portée membre sont persistées automatiquement par utilisateur et par serveur, sans base SQL ni fichier JSON externe. Consultez [Logique et variables sauvegardées](logic-and-variables).",
          },
        ],
      },
      {
        id: "build-the-loop",
        heading: "Construire la boucle d'XP et la carte /rank",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Limiter le gain d'XP avec un cooldown",
                text: "Dans [[trigger:quand /… est utilisée]] (`/claim-xp`), placez la récompense dans [[flow:délai de récupération … de cette exécution pendant … secondes]] par membre afin qu'il ne réclame de l'XP qu'une fois par intervalle.",
              },
              {
                title: "Incrémenter l'XP et tester le passage de niveau",
                text: "Utilisez [[variable:ajouter … à … de cette exécution]] pour ajouter 15 à 30 XP, puis vérifiez avec [[logic:si …]] si [[variable:… de cette exécution]] atteint 100.",
              },
              {
                title: "Mettre en forme la carte /rank",
                text: "Testez votre embed `/rank` dans le [Créateur d'embeds](tools/discord-embed-builder) puis placez un bloc [[action:embed intitulé …]] dans [[action:répondre avec un message enrichi …]].",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Gain d'XP protégé par cooldown avec variables persistantes.",
            blocks: [
              { kind: "trigger", label: "quand /… est utilisée", detail: "claim-xp" },
              {
                kind: "flow",
                label: "délai de récupération … de cette exécution pendant … secondes",
                detail: "3600s",
                indent: 1,
              },
              {
                kind: "variable",
                label: "ajouter … à … de cette exécution",
                detail: "xp + 20",
                indent: 1,
              },
            ],
          },
          {
            type: "p",
            text: "Démarrez avec [Niveaux par commandes](templates/command-levels) pour rester en Free (0 €), ou choisissez [Niveaux et XP](templates/levels) en Starter (3,99 €/mois) pour l'XP automatique sur réactions et les annonces de niveau.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "xp-on-messages",
                question: "Un bot Free peut-il donner de l'XP à chaque message envoyé ?",
                answer: [
                  "Non. Écouter tous les messages exige le déclencheur gateway [[trigger:quand un message est posté]] et l'intent Message Content, réservés à Starter (3,99 €/mois) et plus. En Free, utilisez `/claim-xp` ou des boutons.",
                ],
              },
              {
                id: "rank-card-watermark",
                question: "Comment retirer le pied de page sur la carte /rank ?",
                answer: [
                  "En Free, les messages avec embed portent la mention « Made with Disblock ». Passer le bot en Nano (1,99 €/mois) la retire de tous ses embeds.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-slash-commands-explained": {
    title: "Commandes slash Discord expliquées (options, permissions, HTTP)",
    summary:
      "Comprenez le fonctionnement des commandes slash Discord, sous-commandes, options et interactions HTTP qui restent en ligne gratuitement.",
    seoTitle: "Commandes slash Discord expliquées | Disblock",
    seoDescription:
      "Comprendre les commandes slash Discord : options, sous-commandes, réponses éphémères, permissions et interactions HTTP actives 24/7 en Free.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Les commandes slash sont des commandes `/` natives enregistrées auprès de Discord, avec options typées, saisie guidée et contrôle des permissions directement dans l'interface. Comme Discord envoie chaque invocation en HTTPS signé vers votre URL d'interactions, elles ne demandent aucune connexion gateway et tournent 24/7 sur Disblock Free (0 €).",
          },
        ],
      },
      {
        id: "anatomy",
        heading: "Anatomie d'une commande slash",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Déclencheur de commande ou sous-commande",
                text: "Utilisez [[trigger:quand /… est utilisée]] pour une commande simple comme `/warn`, ou [[trigger:quand /… groupe … sous-commande … est utilisée]] pour grouper des actions comme `/ticket open`.",
              },
              {
                title: "Options typées et choix fixes",
                text: "Ajoutez des blocs [[option:option … texte obligatoire]] (texte, entier, utilisateur, salon, rôle) et [[option:choix … de valeur …]] pour que Discord valide la saisie avant l'exécution. Le [Générateur de commandes slash](tools/discord-slash-command-builder) prépare les options et vérifie les limites de Discord.",
              },
              {
                title: "Permissions et réponses éphémères",
                text: "Calculez les permissions nécessaires avec le [Calculateur de permissions](tools/discord-permissions-calculator) et cochez l'option éphémère sur [[action:répondre …]] pour répondre discrètement.",
              },
            ],
          },
        ],
      },
      {
        id: "http-vs-gateway",
        heading: "Pourquoi les interactions HTTP changent tout",
        blocks: [
          {
            type: "p",
            text: "Un bot classique maintient un WebSocket gateway ouvert en permanence même quand personne ne parle. Les interactions HTTP inversent ce modèle : Discord vérifie la signature Ed25519 et envoie chaque commande, bouton, menu ou modale par requête HTTPS, avec une réponse attendue sous 3 secondes (ou un accusé différé automatique).",
          },
          {
            type: "p",
            text: "C'est pourquoi un bot Disblock Free offre **1 000 DCU par mois** (une commande ou un clic en utilise un) sur jusqu'à **50 serveurs** sans jamais se mettre en veille. Consultez [Intents, permissions et interactions HTTP](discord-setup), [Déclencheurs](triggers) et le modèle gratuit [Commandes de modération](templates/moderation-commands) pour voir des commandes slash avec vérification de rôle.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "command-sync-delay",
                question: "En combien de temps une nouvelle commande slash apparaît-elle ?",
                answer: [
                  "Enregistrer votre bot dans Disblock publie aussitôt les commandes auprès de Discord. Elles apparaissent dans le client Discord en quelques secondes à une minute.",
                ],
              },
              {
                id: "three-second-timeout",
                question: "Que se passe-t-il si une commande HTTP dure plus de 3 secondes ?",
                answer: [
                  "Le moteur Disblock renvoie automatiquement une réponse différée après 2,5 secondes si le flux contient un bloc [[flow:attendre … secondes]] ou un appel HTTP externe, puis met à jour le message une fois terminé.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-bot-hosting-options": {
    title: "Comparatif des options d'hébergement de bot Discord (2026)",
    summary:
      "Comparez PC personnel, VPS Linux, PaaS, hébergement sans code et Disblock : disponibilité, maintenance, mise en veille et coûts réels.",
    seoTitle: "Hébergement bot Discord : options comparées | Disblock",
    seoDescription:
      "Comparez les hébergements de bot Discord : PC local, VPS, conteneurs PaaS et plateformes visuelles comme Disblock (Free 0 € et Starter 3,99 €/mois).",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Le meilleur hébergement dépend de deux choix : écrivez-vous le code vous-même, et votre bot a-t-il besoin d'une connexion gateway permanente ? Un VPS ou PaaS convient aux bots codés sur mesure, tandis qu'une plateforme visuelle gérée comme Disblock prend en charge déploiement, chiffrement et disponibilité dès 0 € en interactions HTTP (sans mise en veille) et 6 €/mois par bot pour les événements gateway.",
          },
        ],
      },
      {
        id: "options-table",
        heading: "Cinq façons d'héberger un bot Discord",
        blocks: [
          {
            type: "table",
            head: [
              "Mode d'hébergement",
              "Gateway WebSocket",
              "Exploitation",
              "Risque de mise en veille",
            ],
            rows: [
              [
                "PC personnel / Raspberry Pi",
                "Oui",
                "Vous gérez OS, redémarrages et connexion",
                "Hors ligne dès que la machine s'éteint",
              ],
              [
                "VPS Linux",
                "Oui",
                "Vous gérez runtime, superviseur et mises à jour",
                "Toujours en ligne si bien configuré",
              ],
              [
                "Plateforme PaaS (conteneurs)",
                "Oui",
                "Déploiement Git ; surveiller RAM et bande passante",
                "Toujours actif en payant ; certaines offres gratuites dorment",
              ],
              [
                "Hébergement sans code (BotGhost, vérifié le 15 déc. 2026)",
                "Oui (3 événements gratuits)",
                "Zéro serveur à gérer",
                "Bot gratuit coupé après 7 jours sans activité ([BotGhost Pricing](https://botghost.com/pricing))",
              ],
              [
                "Blocs gérés (Disblock)",
                "Free : HTTP seul · Starter+ : Gateway",
                "Zéro serveur ; token chiffré et simulateur intégré",
                "Les bots Free ne s'endorment jamais (interactions HTTP)",
              ],
            ],
          },
        ],
      },
      {
        id: "disblock-pricing-model",
        heading: "Une tarification transparente par bot",
        blocks: [
          {
            type: "p",
            text: "Disblock évite de facturer du temps d'inactivité gateway aux petits bots. Chaque compte inclut **3 bots Free** (0 €, 1 000 DCU par mois, un par commande ou clic, 50 serveurs, 5 variables sauvegardées, 7 jours d'historique). Lorsqu'un bot a besoin d'événements gateway, de tâches planifiées ou d'un statut personnalisé, vous ne passez que ce bot en **Starter (3,99 €/mois ou 40 €/an)** avec 10 000 DCU et 250 serveurs.",
          },
          {
            type: "p",
            text: "Les communautés très actives peuvent passer un bot en **Pro (7,99 €/mois ou 80 €/an, 25 000 DCU)**, **Ultra (15,99 €/mois ou 160 €/an, 60 000 DCU)** ou **Max (31,99 €/mois ou 320 €/an, 150 000 DCU)**. Des crédits prépayés (**5 €, 10 € ou 20 €** ; **0,50 € par 1 000 DCU**) couvrent les pics sans facturation surprise. Voir [Tarifs Disblock](pricing), [Offres, limites et facturation](plans-and-billing) et [Disblock vs BotGhost](compare/botghost).",
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "surprise-bills",
                question: "Un pic de trafic peut-il provoquer une facture imprévue ?",
                answer: [
                  "Non. Disblock ne facture jamais de dépassement après coup. Si un bot atteint son quota mensuel sans crédits prépayés disponibles, il attend simplement le mois suivant.",
                ],
              },
              {
                id: "migrate-away",
                question: "Puis-je récupérer mon bot plus tard pour l'héberger ailleurs ?",
                answer: [
                  "Oui. Vous créez et conservez la propriété de l'application dans le Discord Developer Portal : vous pouvez réinitialiser son token et le déplacer à tout moment.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "botghost-alternatives": {
    title: "Meilleures alternatives à BotGhost pour bots Discord (2026)",
    summary:
      "Comparez les alternatives à BotGhost : Disblock pour des bots gratuits qui ne s'éteignent jamais, ou un bot codé avec discord.js et discord.py.",
    seoTitle: "Alternatives à BotGhost pour bot Discord | Disblock",
    seoDescription:
      "Vous cherchez une alternative à BotGhost ? Comparez Disblock (Free 0 € sans veille, Starter 3,99 €/mois) et le code maison, avec sources datées.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Si vous cherchez un éditeur visuel sans coupure après 7 jours d'inactivité ni limite à 5 serveurs en gratuit, **Disblock** est l'alternative la plus directe à BotGhost : 3 bots Free (0 €) restent en ligne en permanence sur jusqu'à 50 serveurs, et Starter coûte 3,99 €/mois par bot (moins que BotGhost Premium à 12,50 $/mois, vérifié le 15 décembre 2026). Si vous codez déjà, `discord.js` ou `discord.py` offrent un contrôle total contre la gestion de votre propre serveur.",
          },
        ],
      },
      {
        id: "comparison",
        heading: "Disblock et BotGhost en un coup d'œil",
        blocks: [
          {
            type: "p",
            text: "Les informations sur BotGhost ci-dessous ont été vérifiées le **15 décembre 2026** sur [BotGhost Pricing](https://botghost.com/pricing). Retrouvez le comparatif complet sur [Disblock vs BotGhost](compare/botghost).",
          },
          {
            type: "table",
            head: ["Critère", "Disblock", "BotGhost (vérifié le 15 déc. 2026)"],
            rows: [
              ["Bots en offre gratuite", "3 bots Free par compte", "1 bot en ligne à la fois"],
              ["Serveurs par bot gratuit", "50 serveurs", "5 serveurs"],
              [
                "Bot gratuit inactif",
                "Ne s'éteint jamais (interactions HTTP)",
                "Éteint après 7 jours sans activité",
              ],
              [
                "Offre payante pour 1 bot",
                "Starter : 3,99 €/mois ou 40 €/an",
                "Premium : 12,50 $/mois ou 75 $/an",
              ],
              [
                "Offre tous vos bots",
                "Aucune (prix par bot)",
                "Premium tous bots : 25 $/mois ou 150 $/an",
              ],
              [
                "Historique des versions",
                "Inclus sur toutes les offres (10 en Free, 50 en Pro, illimité en Ultra/Max)",
                "30 jours avec l'option Priority Hosting (15 $/mois)",
              ],
            ],
          },
        ],
      },
      {
        id: "honest-tradeoffs",
        heading: "Quand choisir Disblock, BotGhost ou du code",
        blocks: [
          {
            type: "list",
            items: [
              "**Choisissez Disblock** pour des bots gratuits qui restent en ligne, sans limite sur le nombre de commandes ou boutons (essayez [Menu de rôles](templates/role-menu) ou [Niveaux par commandes](templates/command-levels)), avec un simulateur, un historique des versions et un tarif Starter de 3,99 €/mois par bot (voir [Tarifs](pricing) et [Offres, limites et facturation](plans-and-billing)).",
              "**Choisissez BotGhost** si vous voulez des déclencheurs d'événements gratuits (3 à la fois), un abonnement unique pour tous vos bots (25 $/mois) ou la musique prête à l'emploi ([BotGhost Pricing](https://botghost.com/pricing), vérifié le 15 déc. 2026).",
              "**Choisissez du code (`discord.js`, `discord.py`, `serenity`)** si vous avez besoin de bases SQL personnalisées, de streaming audio ou d'un hébergement entièrement maison.",
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Ce que couvre l'offre Free de Disblock",
            text: "Les bots Free de Disblock exécutent commandes slash, menus contextuels, boutons, menus déroulants et modales — pas les événements gateway comme [[trigger:quand un membre arrive]] ou [[trigger:quand un message contient …]]. Passer ce bot en Starter (3,99 €/mois) débloque événements et planifications.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "test-before-upgrading",
                question: "Puis-je tester mon bot avant de passer en Starter ?",
                answer: [
                  "Oui. Chaque compte Disblock peut assembler et tester des flux dans le simulateur sans carte bancaire, et héberger jusqu'à 3 bots Free sur 50 serveurs chacun.",
                ],
              },
              {
                id: "disblock-credits",
                question: "Que faire si un bot dépasse 1 000 ou 25 000 DCU par mois ?",
                answer: [
                  "Vous pouvez recharger des crédits prépayés (5 €, 10 € ou 20 €) partagés sur votre compte à 0,50 € les 1 000 DCU supplémentaires, ou passer le bot en Ultra (15,99 €/mois) ou Max (31,99 €/mois).",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-moderation-bot-setup": {
    title: "Configurer un bot de modération Discord sans erreur",
    summary:
      "Configurez des commandes /warn, /mute et /kick réservées aux modérateurs en Free, ou ajoutez l'auto-modération et Discord AutoMod en Starter.",
    seoTitle: "Configurer un bot de modération Discord | Disblock",
    seoDescription:
      "Configurez un bot de modération Discord fiable : /warn, /mute et /kick en Free, filtrage de mots et règles AutoMod Discord en Starter.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Un bot de modération fiable vérifie les rôles et permissions avant d'agir, puis consigne chaque sanction dans un salon de logs privé. Avec Disblock, [Commandes de modération](templates/moderation-commands) fournit `/warn`, `/mute` et `/kick` sur l'offre Free (0 €), tandis que [Modération](templates/moderation) et [AutoMod et protection vocale](templates/automod-shield) ajoutent le filtrage automatique de messages et les règles AutoMod natives en Starter (3,99 €/mois).",
          },
        ],
      },
      {
        id: "permissions-and-templates",
        heading: "Permissions minimales et modèles Free vs Starter",
        blocks: [
          {
            type: "p",
            text: "Ne donnez pas la permission `Administrator` si votre bot ne fait que modérer. Calculez exactement les droits utiles (`Moderate Members`, `Kick Members`, `Ban Members`, `Manage Messages`) dans le [Calculateur de permissions](tools/discord-permissions-calculator) et vérifiez l'ordre des rôles dans [Intents, permissions et interactions HTTP](discord-setup).",
          },
          {
            type: "table",
            head: ["Modèle", "Offre", "Fonctions incluses"],
            rows: [
              [
                "[Commandes de modération](templates/moderation-commands)",
                "Free (0 €)",
                "Commandes `/warn`, `/mute` (10 min) et `/kick` restreintes au rôle modérateur, avec journal en embed.",
              ],
              [
                "[Modération](templates/moderation)",
                "Starter (3,99 €/mois)",
                "Ajoute la suppression automatique par mot-clé via [[trigger:quand un message contient …]] (intent Message Content).",
              ],
              [
                "[AutoMod et protection vocale](templates/automod-shield)",
                "Starter (3,99 €/mois)",
                "Déploie une règle Discord AutoMod native, journalise [[trigger:quand AutoMod agit (ID de règle …)]] et déconnecte en vocal.",
              ],
            ],
          },
        ],
      },
      {
        id: "setup-steps",
        heading: "Configurer votre flux de modération",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Protéger chaque commande par rôle et permission",
                text: "Dans [[trigger:quand /… est utilisée]], vérifiez [[logic:le membre a le rôle …]] (ou [[logic:le membre peut Gérer les messages]]) avant d'exécuter [[action:exclure temporairement … pendant … minutes]], [[action:expulser le membre …]] ou [[action:bannir le membre …]].",
              },
              {
                title: "Envoyer un journal dans le salon mod-log",
                text: "Ajoutez [[action:envoyer un message enrichi …]] avec un bloc [[action:embed intitulé …]] indiquant le modérateur, le membre visé et la raison.",
              },
              {
                title: "Activer l'auto-modération en Starter si besoin",
                text: "En Starter (3,99 €/mois), créez une règle native avec [[action:créer la règle AutoMod … bloquant les mots …]], ou interceptez les messages via [[trigger:quand un message contient …]], [[action:supprimer le message déclencheur]] et [[action:envoyer un message privé à …]].",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Commande /mute protégée par rôle avec sanction temporaire.",
            blocks: [
              { kind: "trigger", label: "quand /… est utilisée", detail: "mute" },
              { kind: "logic", label: "le membre a le rôle …", detail: "@Modérateur", indent: 1 },
              {
                kind: "action",
                label: "exclure temporairement … pendant … minutes",
                detail: "10",
                indent: 1,
              },
            ],
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "why-cant-kick",
                question: "Pourquoi le bot ne peut-il pas exclure ou rendre muet un membre ?",
                answer: [
                  "Discord bloque toute sanction contre le propriétaire du serveur ou contre un membre dont le rôle le plus élevé dépasse ou égale celui du bot.",
                ],
              },
              {
                id: "automod-vs-message-create",
                question: "Vaut-il mieux utiliser Discord AutoMod ou un déclencheur de message ?",
                answer: [
                  "Les règles natives Discord AutoMod bloquent les mots interdits directement côté Discord sans nécessiter l'intent Message Content, et préviennent votre bot uniquement lorsqu'une règle se déclenche.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "discord-ticket-bot-setup": {
    title: "Créer un bot de tickets Discord gratuitement",
    summary:
      "Créez un bot de support par tickets sur Disblock Free (0 €) : file d'attente staff avec boutons ou salons privés automatiques.",
    seoTitle: "Bot de tickets Discord gratuit | Disblock",
    seoDescription:
      "Configurez un bot de tickets Discord gratuit avec Disblock : menu de catégories, boutons Prendre et Fermer, ou salons privés automatiques en Free.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Un bot de tickets Discord repose entièrement sur les commandes slash, menus de sélection, boutons et modales : il fonctionne donc sur l'offre Free de Disblock (0 €) sans jamais s'endormir. Choisissez [Tickets de support](templates/tickets) pour une file d'attente staff avec boutons Prendre et Fermer, ou [Tickets dynamiques (salon automatique)](templates/dynamic-tickets) pour ouvrir un salon privé par demande.",
          },
        ],
      },
      {
        id: "two-ticket-workflows",
        heading: "File d'attente staff ou salons privés",
        blocks: [
          {
            type: "table",
            head: ["Modèle", "Offre", "Gestion des demandes"],
            rows: [
              [
                "[Tickets de support](templates/tickets)",
                "Free (0 €)",
                "`/ticket-panel` publie un menu de catégories ; chaque ticket numéroté (`{server:ticket_count}`) arrive dans le salon staff avec les boutons Prendre et Fermer.",
              ],
              [
                "[Tickets dynamiques (salon automatique)](templates/dynamic-tickets)",
                "Free (0 €)",
                "`/ticket` crée un salon privé visible uniquement par l'auteur et le staff, avec un bouton Fermer qui supprime le salon.",
              ],
            ],
          },
        ],
      },
      {
        id: "setup-steps",
        heading: "Mettre en place vos tickets en quatre étapes",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Publier le panneau ou la commande /ticket",
                text: "Utilisez [[trigger:quand /… est utilisée]] pour envoyer un message doté d'un [[action:menu de choix ID … indication …]] (ou d'un bouton) permettant d'ouvrir une demande. Le [Créateur de composants](tools/discord-components-builder) affiche un aperçu du menu et des boutons.",
              },
              {
                title: "Recueillir les détails ou créer le salon privé",
                text: "Ouvrez un formulaire avec [[action:ouvrir le formulaire … intitulé …]] et [[trigger:quand le formulaire … est envoyé]], ou créez un salon avec [[action:créer un salon textuel … dans la catégorie … sujet … mode lent … secondes]]. Rendez-le privé avec [[action:dans le salon … pour le rôle … autoriser à voir et écrire]] : d'abord pour un rôle que possède votre bot, puis interdisez de voir à `{server.id}`, l'identifiant du rôle `@everyone`, et autorisez le membre et le rôle staff.",
              },
              {
                title: "Relier les boutons Prendre et Fermer",
                text: "Interceptez les clics avec [[trigger:quand le bouton … est cliqué]], vérifiez [[logic:le membre a le rôle …]] pour le rôle staff, puis mettez la carte à jour via [[action:changer le message cliqué en …]] ou supprimez le salon avec [[action:supprimer le salon … raison …]].",
              },
              {
                title: "Vérifier les permissions et enregistrer",
                text: "Assurez-vous que le bot possède `Manage Channels` et `Manage Roles` pour les salons dynamiques, puis testez dans le simulateur. Voir [Déclencheurs](triggers) pour les modales et composants.",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Création d'un salon privé avec accès réservé au staff.",
            blocks: [
              { kind: "trigger", label: "quand /… est utilisée", detail: "ticket" },
              {
                kind: "action",
                label: "créer un salon textuel … dans la catégorie … sujet … mode lent … secondes",
                detail: "ticket-{user.name}",
                indent: 1,
              },
              {
                kind: "action",
                label: "dans le salon … pour le rôle … autoriser à voir et écrire",
                detail: "@Votre bot",
                indent: 1,
              },
              {
                kind: "action",
                label: "dans le salon … pour le rôle … interdire de voir (cacher)",
                detail: "{server.id}",
                indent: 1,
              },
              {
                kind: "action",
                label: "dans le salon … pour le membre … autoriser à voir et écrire",
                detail: "{user.id}",
                indent: 1,
              },
              {
                kind: "action",
                label: "dans le salon … pour le rôle … autoriser à voir et écrire",
                detail: "@Staff",
                indent: 1,
              },
            ],
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "tickets-on-free",
                question: "Combien de tickets un bot Free peut-il traiter par mois ?",
                answer: [
                  "Un bot Free inclut 1 000 DCU par mois : chaque commande, sélection de menu ou clic de bouton en utilise un. Au-delà, ajoutez 5 € de crédits prépayés (0,50 € par 1 000 DCU) ou passez ce bot en Nano (1,99 €/mois, 5 000 DCU).",
                ],
              },
              {
                id: "are-tickets-private",
                question: "Qui peut voir un salon de ticket ?",
                answer: [
                  "Avec Dynamic Tickets, le membre qui l'a ouvert, votre rôle staff, le bot et les administrateurs du serveur. Le modèle masque lui-même le salon à `@everyone` : la catégorie ne sert qu'à regrouper les tickets. Si cette catégorie donne accès à d'autres rôles, ils voient aussi ses tickets.",
                ],
              },
              {
                id: "who-can-close",
                question: "Puis-je empêcher un membre de fermer le ticket d'un autre ?",
                answer: [
                  "Oui. Vérifiez [[logic:le membre a le rôle …]] au début du déclencheur [[trigger:quand le bouton … est cliqué]] des boutons Prendre et Fermer, et renvoyez un [[action:répondre …]] éphémère aux autres membres.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "make-a-discord-bot-without-coding": {
    title: "Créer un bot Discord sans coder",
    summary:
      "Créez une application Discord, assemblez une première commande en blocs, invitez le bot et gardez-le en ligne gratuitement, sans écrire de code.",
    seoTitle: "Créer un bot Discord sans coder, étape par étape | Disblock",
    seoDescription:
      "Créer un bot Discord sans coder : l'application Discord, une commande slash en blocs, l'invitation du bot et son hébergement gratuit, étape par étape.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Pour créer un bot Discord sans coder, créez une application dans le portail développeur Discord, connectez son token à un outil no-code comme Disblock, assemblez une commande en blocs, enregistrez, puis invitez le bot sur votre serveur. Disblock l'héberge ensuite : un bot Free (0 €) répond aux commandes slash, aux boutons et aux menus jour et nuit, avec 1 000 DCU par mois (une commande ou un clic en utilise un).",
          },
        ],
      },
      {
        id: "what-you-need",
        heading: "Ce qu'il vous faut",
        blocks: [
          {
            type: "list",
            items: [
              "Un compte Discord, et un serveur où vous avez la permission **Gérer le serveur**.",
              "Un navigateur sur un ordinateur. Il n'y a rien à installer, ni serveur à louer.",
              "Une idée de ce que le bot doit faire. Commencez par une seule commande : le reste viendra ensuite.",
            ],
          },
          {
            type: "p",
            text: "Le bot est une application à vous, avec son nom et son image. Vous en restez propriétaire, quel que soit l'outil qui le construit.",
          },
        ],
      },
      {
        id: "steps",
        heading: "Créer le bot en cinq étapes",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Créer l'application Discord",
                text: "Ouvrez le [portail développeur Discord](https://discord.com/developers/applications), cliquez sur **New Application** et donnez-lui un nom. Dans sa page **Bot**, cliquez sur **Reset Token** et copiez le token.",
              },
              {
                title: "La connecter à Disblock",
                text: "Connectez-vous à Disblock avec Discord, cliquez sur **Nouveau bot** et collez le token. Disblock le vérifie auprès de Discord et le chiffre. Un token est un mot de passe : ne le publiez jamais dans un salon.",
              },
              {
                title: "Construire une première commande",
                text: "Glissez [[trigger:quand /… est utilisée]] sur le canevas, nommez la commande `hello`, puis emboîtez [[action:répondre …]] à l'intérieur avec le texte `Salut {user}, bienvenue !`.",
              },
              {
                title: "Tester, puis enregistrer",
                text: "Lancez la commande dans le simulateur pour voir la réponse sans ouvrir Discord. Cliquez ensuite sur **Enregistrer** : la commande est déclarée à Discord et le bot est en ligne en quelques secondes.",
              },
              {
                title: "Inviter le bot",
                text: "Dans **Paramètres → Serveurs**, cliquez sur **Ajouter à un serveur**. Le lien ne demande que les permissions utiles à vos blocs. Tapez `/hello` dans un salon : le bot répond.",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Tout le programme d'un premier bot : un déclencheur et une réponse.",
            blocks: [
              { kind: "trigger", label: "quand /hello est utilisée", detail: "Dire bonjour" },
              { kind: "action", label: "répondre", detail: "Salut {user}, bienvenue !", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "Le [guide de démarrage](getting-started) montre chaque étape en détail. Pour ajouter du gras, des titres ou des citations à la réponse, essayez-les dans l'[Aperçu de mise en forme](tools/discord-text-formatting).",
          },
        ],
      },
      {
        id: "what-to-build",
        heading: "Que construire ensuite",
        blocks: [
          {
            type: "p",
            text: "Un modèle va plus vite qu'une page blanche. Chacun est un bot complet, que vous ouvrez dans l'éditeur et modifiez bloc par bloc. Ces trois-là fonctionnent avec l'offre Free :",
          },
          {
            type: "table",
            head: ["Vous voulez", "Modèle", "Ce qu'il ajoute"],
            rows: [
              [
                "Laisser les membres choisir leurs rôles",
                "[Menu de rôles](templates/role-menu)",
                "Un menu qui donne un rôle, ou l'enlève si on le choisit à nouveau",
              ],
              [
                "Répondre aux demandes d'aide",
                "[Tickets de support](templates/tickets)",
                "Un menu de sujets, et des cartes numérotées pour votre staff",
              ],
              [
                "Récompenser l'activité",
                "[Niveaux par commandes](templates/command-levels)",
                "De l'XP une fois par heure, des niveaux et une carte `/rank`",
              ],
            ],
          },
        ],
      },
      {
        id: "limits",
        heading: "Ce qu'un bot gratuit sans code ne fait pas",
        blocks: [
          {
            type: "p",
            text: "Sur Disblock, un bot Free répond aux **interactions** : commandes slash, menus contextuels, boutons, menus de sélection et formulaires. Il ne réagit pas aux **événements**, comme l'arrivée d'un membre, un message ou une réaction, et ne lance aucune tâche planifiée. Il faut pour cela Starter, Pro, Ultra ou Max, à partir de 3,99 € par mois et par bot : voyez les [tarifs](pricing) et le guide [Offres, limites et facturation](plans-and-billing).",
          },
          {
            type: "p",
            text: "Le code reste préférable pour diffuser de l'audio, utiliser sa propre base de données ou dépendre d'une bibliothèque précise. Pour des commandes, des rôles, des tickets, des niveaux et de la modération, les blocs font le même travail.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "really-free",
                question: "Peut-on créer un bot Discord gratuitement ?",
                answer: [
                  "Oui. Créer l'application chez Discord ne coûte rien, et Disblock héberge jusqu'à 3 bots Free par compte, avec 1 000 DCU par mois chacun (une commande ou un clic en utilise un). Un bot Free affiche une petite mention « Made with Disblock ».",
                ],
              },
              {
                id: "stay-online",
                question: "Mon ordinateur doit-il rester allumé ?",
                answer: [
                  "Non. Disblock héberge le bot : il répond même quand votre ordinateur est éteint. Un bot que vous codez vous-même doit tourner quelque part, sur votre ordinateur ou sur un serveur que vous entretenez.",
                ],
              },
              {
                id: "on-a-phone",
                question: "Peut-on le faire sur téléphone ?",
                answer: [
                  "Disblock s'ouvre sur un téléphone, mais glisser des blocs est bien plus facile avec une souris et un grand écran. Construisez sur ordinateur, puis testez le bot dans l'application Discord.",
                ],
              },
              {
                id: "bot-not-answering",
                question: "Pourquoi mon bot ne répond-il pas ?",
                answer: [
                  "Vérifiez que vous avez cliqué sur **Enregistrer**, que le bot est sur le serveur et qu'il voit le salon. Si la commande n'apparaît pas, rechargez Discord. Le [guide de dépannage](troubleshooting) couvre les autres causes.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  "scratch-blocks-discord-bot": {
    title: "Créer un bot Discord avec des blocs, comme dans Scratch",
    summary:
      "Scratch ne peut pas faire tourner un bot Discord. Deux éditeurs de blocs le peuvent : Scratch For Discord, qui exporte du code, et Disblock, qui héberge.",
    seoTitle: "Bot Discord avec des blocs Scratch : 2 options | Disblock",
    seoDescription:
      "Peut-on créer un bot Discord avec Scratch ? Pas avec Scratch lui-même. Deux éditeurs de blocs comparés : Scratch For Discord et Disblock.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Scratch ne peut pas créer de bot Discord : ses projets tournent dans une page web et n'ont aucun bloc pour Discord. Deux éditeurs reprennent la même façon d'emboîter des blocs. **Scratch For Discord**, gratuit et open source, vous donne un projet Node.js à faire tourner vous-même. **Disblock** héberge le bot pour vous, à partir de 0 €. Prenez le premier pour apprendre comment marche le code, le second pour avoir un bot qui reste en ligne.",
          },
        ],
      },
      {
        id: "comparison",
        heading: "Scratch For Discord et Disblock comparés",
        blocks: [
          {
            type: "p",
            text: "Les faits sur Scratch For Discord viennent de [son dépôt public](https://github.com/Androz2091/scratch-for-discord), vérifié le **27 décembre 2026**. Nous éditons Disblock : jugez par vous-même, les deux s'essaient gratuitement.",
          },
          {
            type: "table",
            head: ["", "Scratch For Discord", "Disblock"],
            rows: [
              [
                "Prix",
                "Gratuit, licence MIT",
                "Offre Free à 0 € ; Nano à partir de 1,99 € par mois et par bot",
              ],
              [
                "Où tourne le bot",
                "Là où vous le lancez : votre ordinateur ou un serveur que vous gérez",
                "Hébergé par Disblock, jour et nuit",
              ],
              [
                "Ce que vous obtenez",
                "Un projet Node.js utilisant discord.js, à lire et à modifier",
                "Un programme en blocs, que vous pouvez exporter en fichier",
              ],
              [
                "Token du bot",
                "Écrit dans un bloc « Connect to Discord with token »",
                "Saisi une fois dans les paramètres du bot, puis chiffré",
              ],
              [
                "Intents privilégiés",
                "Server Members et Message Content, pour tous les bots",
                "Seulement ceux dont vos blocs ont besoin",
              ],
              [
                "Événements, comme l'arrivée d'un membre",
                "Inclus",
                "Avec Starter, Pro, Ultra ou Max, à partir de 3,99 € par mois et par bot",
              ],
            ],
          },
        ],
      },
      {
        id: "how-blocks-work",
        heading: "Comment des blocs deviennent un bot",
        blocks: [
          {
            type: "p",
            text: "Si vous connaissez Scratch, vous connaissez l'idée. Dans Scratch, « quand le drapeau est cliqué » démarre une pile de blocs. Dans un bot Discord, c'est un déclencheur comme [[trigger:quand /… est utilisée]] ou [[trigger:quand le bouton … est cliqué]], et les blocs à l'intérieur s'exécutent de haut en bas.",
          },
          {
            type: "table",
            head: ["Dans Scratch", "Dans Disblock", "Sur votre serveur"],
            rows: [
              [
                "quand le drapeau est cliqué",
                "quand /… est utilisée",
                "Quelqu'un lance une commande",
              ],
              ["dire Bonjour !", "répondre", "Le bot répond dans le salon"],
              ["si … alors … sinon", "si / sinon", "Le bot vérifie un rôle ou un nombre"],
              [
                "variables",
                "variables de membre et de serveur",
                "Le bot se souvient de points ou d'un compteur",
              ],
            ],
          },
          {
            type: "blocks",
            caption: "Une première pile : une commande, et sa réponse.",
            blocks: [
              { kind: "trigger", label: "quand /hello est utilisée", detail: "Dire bonjour" },
              { kind: "action", label: "répondre", detail: "Salut {user}, bienvenue !", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "Le [tour de l'éditeur de blocs](block-editor) montre la palette, la recherche et les raccourcis, et le guide [logique et variables](logic-and-variables) explique les conditions, les boucles et les valeurs sauvegardées.",
          },
        ],
      },
      {
        id: "learn-by-example",
        heading: "Apprendre avec un bot terminé",
        blocks: [
          {
            type: "p",
            text: "Démonter un bot qui marche est le moyen le plus rapide d'apprendre. [Boucles, listes et rangs](templates/logic-flow-toolkit) utilise tous les blocs de logique dans deux courtes commandes, et [Butin quotidien](templates/daily-bag-quest) construit un petit jeu avec un délai et un inventaire. Ouvrez-en un, lancez-le dans le simulateur et changez un bloc pour voir l'effet.",
          },
          {
            type: "callout",
            tone: "note",
            title: "Pour une classe ou un club de code",
            text: "Discord demande à ses membres d'avoir au moins 13 ans, et plus dans certains pays. Le simulateur fonctionne sans serveur Discord, mais la connexion à Disblock passe par un compte Discord.",
          },
        ],
      },
      {
        id: "faq",
        heading: "Questions fréquentes",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "scratch-extension",
                question: "Existe-t-il une extension Discord pour Scratch ?",
                answer: [
                  "La liste d'extensions de Scratch n'en propose pas. Scratch For Discord est un éditeur séparé, inspiré de Scratch, qui n'en fait pas partie.",
                ],
              },
              {
                id: "import-scratch",
                question: "Peut-on importer un projet Scratch dans Disblock ?",
                answer: [
                  "Non. Un projet Scratch déplace des lutins sur une scène, et un bot répond à des personnes dans une discussion : leurs blocs n'ont en commun que la forme.",
                ],
              },
              {
                id: "is-it-free",
                question: "Un bot Discord en blocs est-il gratuit ?",
                answer: [
                  "Avec Disblock, oui, pour les commandes, les boutons et les menus : jusqu'à 3 bots Free par compte, avec 1 000 DCU par mois chacun (une commande ou un clic en utilise un). Avec Scratch For Discord, l'éditeur est gratuit, et vous fournissez l'ordinateur ou le serveur où tourne le bot.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};
