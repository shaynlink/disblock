/** Les huit articles de lancement du blog en français : chargés uniquement sur les pages du blog en français. */
import type { BlogPosts } from "./blogData.ts";

export const BLOG_POSTS_FR: BlogPosts = {
  "welcome-bot-without-code": {
    title: "Créer un bot de bienvenue Discord sans code",
    summary:
      "Créez un bot de bienvenue Discord visuellement avec Disblock : accueil automatique à l'arrivée en Pro ou sas de vérification gratuit via interactions HTTP.",
    seoTitle: "Bot de bienvenue Discord sans code | Disblock",
    seoDescription:
      "Créez un bot de bienvenue Discord sans coder : messages d'arrivée automatiques et rôle de départ en Pro, ou sas de vérification Free toujours en ligne.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Vous pouvez créer un bot de bienvenue Discord sans écrire de code en assemblant un déclencheur, un message et un bloc de rôle dans Disblock. Pour envoyer un message automatique dès qu'un membre rejoint le serveur, il faut le déclencheur gateway [[trigger:when a member joins]] inclus dans l'offre Pro (6 €/mois par bot). Pour rester en Free (0 €), utilisez une commande `/verify-panel` avec un bouton d'acceptation qui fonctionne via les interactions HTTP.",
          },
        ],
      },
      {
        id: "free-vs-pro",
        heading: "Solution Free vs accueil automatique en Pro",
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
                "[Verification Gate](templates/verification-gate)",
                "Free (0 €)",
                "Publie le règlement avec `/verify-panel` ; cliquer sur « J'accepte » donne le rôle membre et incrémente `{server:verified_members}`.",
              ],
              [
                "[Welcome & Goodbye](templates/welcome)",
                "Pro (6 €/mois)",
                "Se lance automatiquement sur [[trigger:when a member joins]] et [[trigger:when a member leaves]], attribue un rôle de départ et compte `{server:member_joins}`.",
              ],
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Intent privilégié pour les arrivées",
            text: "Les déclencheurs automatiques d'arrivée et de départ exigent l'intent privilégié **Server Members** dans le portail développeur Discord. Le modèle gratuit [Verification Gate](templates/verification-gate) n'a besoin d'aucun intent privilégié.",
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
                text: "Partez de [Verification Gate](templates/verification-gate) sur un bot Free, ou de [Welcome & Goodbye](templates/welcome) sur un bot Pro.",
              },
              {
                title: "Renseigner salons, rôles et dates",
                text: "Indiquez vos identifiants de salon et de rôle, ajoutez des dates dynamiques avec le [Générateur de timestamps](tools/discord-timestamp-generator) et consultez [Messages, embeds et placeholders](messages-and-placeholders).",
              },
              {
                title: "Tester dans le simulateur puis enregistrer",
                text: "Lancez le flux dans le simulateur intégré de Disblock, puis cliquez sur Enregistrer. Vos commandes et déclencheurs sont en ligne en quelques secondes.",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Une pile de bienvenue Pro déclenchée à l'arrivée d'un membre.",
            blocks: [
              { kind: "trigger", label: "when a member joins", detail: "Intent Server Members" },
              {
                kind: "action",
                label: "send",
                detail: "Bienvenue {user} sur {server} ! Membre #{server:member_joins}",
                indent: 1,
              },
              { kind: "role", label: "give role …", detail: "@Membre", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "Pour la version Free, remplacez le déclencheur d'arrivée par [[trigger:when /… is used]] pour publier un bouton avec [[action:button … style blue ID …]], puis gérez le clic avec [[trigger:when button ID … is clicked]] et [[role:give role …]]. Consultez [Déclencheurs](triggers) pour voir tous les blocs d'interaction.",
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
                  "Les bots Free ajoutent une discrète mention « Made with Disblock » sous le dernier embed des messages enrichis. Les messages en texte brut restent inchangés, et passer le bot en Pro (6 €/mois) retire automatiquement ce pied.",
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
      "Comparez les rôles par réaction et les menus de sélection sur Discord : expérience membre, limites, Free vs Pro et modèle Disblock adapté.",
    seoTitle: "Rôles par réaction vs menu de sélection | Disblock",
    seoDescription:
      "Faut-il choisir les réactions emoji ou les menus déroulants pour attribuer des rôles sur Discord ? Limites, UX et offre Free vs Pro.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Les menus de sélection offrent une meilleure expérience sur la plupart des serveurs : les membres choisissent un rôle nommé dans une liste déroulante, reçoivent une confirmation privée et ne butent jamais sur la limite de 20 réactions par message. Dans Disblock, un menu de rôles tourne en plus sur l'offre Free (0 €) grâce à [[trigger:when select menu ID … is chosen]], alors que les réactions exigent Pro (6 €/mois) car [[trigger:when reaction … is added]] est un événement gateway.",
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
                "Free (0 €) via [Role Menu](templates/role-menu)",
                "Pro (6 €/mois) via [Reaction Roles](templates/reaction-roles)",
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
            text: "Avec le modèle gratuit [Role Menu](templates/role-menu), une commande `/roles-panel` créée avec [[trigger:when /… is used]] envoie un embed accompagné d'un bloc [[action:select menu ID … placeholder …]] et de choix [[action:option … value …]]. Lorsqu'un membre sélectionne un rôle, [[trigger:when select menu ID … is chosen]] vérifie [[logic:member has role …]] dans [[logic:if …]], ajoute ou retire le rôle avec [[role:give role …]] ou [[role:remove role …]], puis répond en mode éphémère avec [[action:reply …]].",
          },
          {
            type: "blocks",
            caption: "Menu de rôles Free avec bascule automatique et réponse éphémère.",
            blocks: [
              { kind: "trigger", label: "when select menu ID … is chosen", detail: "roles_menu" },
              { kind: "logic", label: "if …", detail: "member has role {selected}", indent: 1 },
              { kind: "role", label: "remove role …", detail: "{selected}", indent: 2 },
              { kind: "action", label: "reply …", detail: "Rôle retiré (éphémère)", indent: 2 },
            ],
          },
          {
            type: "p",
            text: "Avec le modèle Pro [Reaction Roles](templates/reaction-roles), deux déclencheurs gateway — [[trigger:when reaction … is added]] et [[trigger:when reaction … is removed]] — surveillent un message et mettent le rôle à jour automatiquement. Lisez [Déclencheurs](triggers) pour distinguer interactions et événements.",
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
                  "Les réactions restent pratiques pour un emoji unique sous une annonce ou un règlement, si votre bot est déjà sur Pro (6 €/mois) pour d'autres événements gateway.",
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
      "Mettez en place XP persistante, cooldowns et cartes /rank dans Disblock : par commandes en Free ou par réactions en Pro.",
    seoTitle: "Système de niveaux et XP Discord | Disblock",
    seoDescription:
      "Créez un bot de niveaux et d'XP Discord sans code : XP par commandes sur l'offre Free de Disblock ou XP automatique par réactions en Pro.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Un système de niveaux Discord enregistre un compteur d'XP et un niveau par membre, protégés par un cooldown pour éviter le spam. Sur Disblock Free (0 €), les membres utilisent `/claim-xp` et `/rank` dans la limite des 5 variables sauvegardées grâce à [Levels with commands](templates/command-levels). En Pro (6 €/mois), [Levels & XP](templates/levels) ajoute le gain d'XP automatique sur les réactions.",
          },
        ],
      },
      {
        id: "variables-and-cooldowns",
        heading: "Variables, cooldowns et limites Free vs Pro",
        blocks: [
          {
            type: "p",
            text: "Chaque bot Free dispose de **5 variables sauvegardées** et de **1 000 exécutions par mois**, ce qui suffit pour un système complet par commandes (`xp` et `level` par membre). L'offre Pro (6 €/mois) passe à **25 000 exécutions par mois**, débloque les **variables sauvegardées illimitées** et active les déclencheurs gateway comme [[trigger:when reaction … is added]] et [[trigger:when a message is created]].",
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
                text: "Dans [[trigger:when /… is used]] (`/claim-xp`), placez la récompense dans [[flow:cooldown this run's … for … s]] par membre afin qu'il ne réclame de l'XP qu'une fois par intervalle.",
              },
              {
                title: "Incrémenter l'XP et tester le passage de niveau",
                text: "Utilisez [[variable:change this run's … by …]] pour ajouter 15 à 30 XP, puis vérifiez avec [[logic:if …]] si [[variable:this run's …]] atteint 100.",
              },
              {
                title: "Mettre en forme la carte /rank",
                text: "Testez votre embed `/rank` dans le [Créateur d'embeds](tools/discord-embed-builder) puis placez un bloc [[action:embed title …]] dans [[action:reply with rich message …]].",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Gain d'XP protégé par cooldown avec variables persistantes.",
            blocks: [
              { kind: "trigger", label: "when /… is used", detail: "claim-xp" },
              { kind: "flow", label: "cooldown this run's … for … s", detail: "3600s", indent: 1 },
              { kind: "variable", label: "change this run's … by …", detail: "xp + 20", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "Démarrez avec [Levels with commands](templates/command-levels) pour rester en Free (0 €), ou choisissez [Levels & XP](templates/levels) en Pro (6 €/mois) pour l'XP automatique sur réactions et les annonces de niveau.",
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
                  "Non. Écouter tous les messages exige le déclencheur gateway [[trigger:when a message is created]] et l'intent Message Content, réservés à Pro (6 €/mois) et plus. En Free, utilisez `/claim-xp` ou des boutons.",
                ],
              },
              {
                id: "rank-card-watermark",
                question: "Comment retirer le pied de page sur la carte /rank ?",
                answer: [
                  "En Free, les messages avec embed portent la mention « Made with Disblock ». Passer le bot en Pro (6 €/mois) la retire de tous ses embeds.",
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
                text: "Utilisez [[trigger:when /… is used]] pour une commande simple comme `/warn`, ou [[trigger:when /… group … subcommand … is used]] pour grouper des actions comme `/ticket open`.",
              },
              {
                title: "Options typées et choix fixes",
                text: "Ajoutez des blocs [[option:option … text required]] (texte, entier, utilisateur, salon, rôle) et [[option:choice label … value …]] pour que Discord valide la saisie avant l'exécution.",
              },
              {
                title: "Permissions et réponses éphémères",
                text: "Calculez les permissions nécessaires avec le [Calculateur de permissions](tools/discord-permissions-calculator) et cochez l'option éphémère sur [[action:reply …]] pour répondre discrètement.",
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
            text: "C'est pourquoi un bot Disblock Free offre **1 000 exécutions par mois** sur jusqu'à **50 serveurs** sans jamais se mettre en veille. Consultez [Intents, permissions et interactions HTTP](discord-setup), [Déclencheurs](triggers) et le modèle gratuit [Moderation Commands](templates/moderation-commands) pour voir des commandes slash avec vérification de rôle.",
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
                  "Le moteur Disblock renvoie automatiquement une réponse différée après 2,5 secondes si le flux contient un bloc [[flow:wait … seconds]] ou un appel HTTP externe, puis met à jour le message une fois terminé.",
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
      "Comparez les hébergements de bot Discord : PC local, VPS, conteneurs PaaS et plateformes visuelles comme Disblock (Free 0 € et Pro 6 €/mois).",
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
                "Free : HTTP seul · Pro+ : Gateway",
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
            text: "Disblock évite de facturer du temps d'inactivité gateway aux petits bots. Chaque compte inclut **3 bots Free** (0 €, 1 000 exécutions par mois, 50 serveurs, 5 variables sauvegardées, 7 jours d'historique). Lorsqu'un bot a besoin d'événements gateway, de tâches planifiées ou d'un statut personnalisé, vous ne passez que ce bot en **Pro (6 €/mois ou 60 €/an)** avec 25 000 exécutions et 2 500 serveurs.",
          },
          {
            type: "p",
            text: "Les communautés très actives peuvent passer un bot en **Ultra (20 €/mois ou 200 €/an, 100 000 exécutions, serveurs illimités)** ou **Max (50 €/mois ou 500 €/an, 1 000 000 d'exécutions en usage raisonnable)**. Des crédits prépayés (**5 €, 10 € ou 20 €** ; **0,50 € par 1 000 exécutions**) couvrent les pics sans facturation surprise. Voir [Tarifs Disblock](pricing), [Offres, limites et facturation](plans-and-billing) et [Disblock vs BotGhost](compare/botghost).",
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
      "Vous cherchez une alternative à BotGhost ? Comparez Disblock (Free 0 € sans veille, Pro 6 €/mois) et le code maison, avec sources datées.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Si vous cherchez un éditeur visuel sans coupure après 7 jours d'inactivité ni limite à 5 serveurs en gratuit, **Disblock** est l'alternative la plus directe à BotGhost : 3 bots Free (0 €) restent en ligne en permanence sur jusqu'à 50 serveurs, et Pro coûte 6 €/mois par bot (environ moitié moins que BotGhost Premium à 12,50 $/mois, vérifié le 15 décembre 2026). Si vous codez déjà, `discord.js` ou `discord.py` offrent un contrôle total contre la gestion de votre propre serveur.",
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
                "Pro : 6 €/mois ou 60 €/an",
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
              "**Choisissez Disblock** pour des bots gratuits qui restent en ligne, sans limite sur le nombre de commandes ou boutons (essayez [Role Menu](templates/role-menu) ou [Levels with commands](templates/command-levels)), avec un simulateur, un historique des versions et un tarif Pro de 6 €/mois par bot (voir [Tarifs](pricing) et [Offres, limites et facturation](plans-and-billing)).",
              "**Choisissez BotGhost** si vous voulez des déclencheurs d'événements gratuits (3 à la fois), un abonnement unique pour tous vos bots (25 $/mois) ou la musique prête à l'emploi ([BotGhost Pricing](https://botghost.com/pricing), vérifié le 15 déc. 2026).",
              "**Choisissez du code (`discord.js`, `discord.py`, `serenity`)** si vous avez besoin de bases SQL personnalisées, de streaming audio ou d'un hébergement entièrement maison.",
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Ce que couvre l'offre Free de Disblock",
            text: "Les bots Free de Disblock exécutent commandes slash, menus contextuels, boutons, menus déroulants et modales — pas les événements gateway comme [[trigger:when a member joins]] ou [[trigger:when a message contains …]]. Passer ce bot en Pro (6 €/mois) débloque événements et planifications.",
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
                question: "Puis-je tester mon bot avant de passer en Pro ?",
                answer: [
                  "Oui. Chaque compte Disblock peut assembler et tester des flux dans le simulateur sans carte bancaire, et héberger jusqu'à 3 bots Free sur 50 serveurs chacun.",
                ],
              },
              {
                id: "disblock-credits",
                question: "Que faire si un bot dépasse 1 000 ou 25 000 exécutions par mois ?",
                answer: [
                  "Vous pouvez recharger des crédits prépayés (5 €, 10 € ou 20 €) partagés sur votre compte à 0,50 € les 1 000 exécutions supplémentaires, ou passer le bot en Ultra (20 €/mois) ou Max (50 €/mois).",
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
      "Configurez des commandes /warn, /mute et /kick réservées aux modérateurs en Free, ou ajoutez l'auto-modération et Discord AutoMod en Pro.",
    seoTitle: "Configurer un bot de modération Discord | Disblock",
    seoDescription:
      "Configurez un bot de modération Discord fiable : /warn, /mute et /kick en Free, filtrage de mots et règles AutoMod Discord en Pro.",
    sections: [
      {
        id: "quick-answer",
        heading: "Réponse rapide",
        blocks: [
          {
            type: "p",
            text: "Un bot de modération fiable vérifie les rôles et permissions avant d'agir, puis consigne chaque sanction dans un salon de logs privé. Avec Disblock, [Moderation Commands](templates/moderation-commands) fournit `/warn`, `/mute` et `/kick` sur l'offre Free (0 €), tandis que [Moderation](templates/moderation) et [AutoMod & Voice Shield](templates/automod-shield) ajoutent le filtrage automatique de messages et les règles AutoMod natives en Pro (6 €/mois).",
          },
        ],
      },
      {
        id: "permissions-and-templates",
        heading: "Permissions minimales et modèles Free vs Pro",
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
                "[Moderation Commands](templates/moderation-commands)",
                "Free (0 €)",
                "Commandes `/warn`, `/mute` (10 min) et `/kick` restreintes au rôle modérateur, avec journal en embed.",
              ],
              [
                "[Moderation](templates/moderation)",
                "Pro (6 €/mois)",
                "Ajoute la suppression automatique par mot-clé via [[trigger:when a message contains …]] (intent Message Content).",
              ],
              [
                "[AutoMod & Voice Shield](templates/automod-shield)",
                "Pro (6 €/mois)",
                "Déploie une règle Discord AutoMod native, journalise [[trigger:when AutoMod runs (rule ID …)]] et déconnecte en vocal.",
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
                text: "Dans [[trigger:when /… is used]], vérifiez [[logic:member has role …]] (ou [[logic:member has permission Manage Messages]]) avant d'exécuter [[action:timeout member … for … minutes]], [[action:kick member …]] ou [[action:ban member …]].",
              },
              {
                title: "Envoyer un journal dans le salon mod-log",
                text: "Ajoutez [[action:send rich message …]] avec un bloc [[action:embed title …]] indiquant le modérateur, le membre visé et la raison.",
              },
              {
                title: "Activer l'auto-modération en Pro si besoin",
                text: "En Pro (6 €/mois), créez une règle native avec [[action:create AutoMod rule … blocking keywords …]], ou interceptez les messages via [[trigger:when a message contains …]], [[action:delete triggering message]] et [[action:direct message member …]].",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Commande /mute protégée par rôle avec sanction temporaire.",
            blocks: [
              { kind: "trigger", label: "when /… is used", detail: "mute" },
              { kind: "logic", label: "member has role …", detail: "@Modérateur", indent: 1 },
              { kind: "action", label: "timeout member … for … minutes", detail: "10", indent: 1 },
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
            text: "Un bot de tickets Discord repose entièrement sur les commandes slash, menus de sélection, boutons et modales : il fonctionne donc sur l'offre Free de Disblock (0 €) sans jamais s'endormir. Choisissez [Support Tickets](templates/tickets) pour une file d'attente staff avec boutons Prendre et Fermer, ou [Dynamic Tickets (Auto-Channel)](templates/dynamic-tickets) pour ouvrir un salon privé par demande.",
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
                "[Support Tickets](templates/tickets)",
                "Free (0 €)",
                "`/ticket-panel` publie un menu de catégories ; chaque ticket numéroté (`{server:ticket_count}`) arrive dans le salon staff avec les boutons Prendre et Fermer.",
              ],
              [
                "[Dynamic Tickets (Auto-Channel)](templates/dynamic-tickets)",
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
                text: "Utilisez [[trigger:when /… is used]] pour envoyer un message doté d'un [[action:select menu ID … placeholder …]] (ou d'un bouton) permettant d'ouvrir une demande.",
              },
              {
                title: "Recueillir les détails ou créer le salon privé",
                text: "Ouvrez un formulaire avec [[action:open modal ID … title …]] et [[trigger:when modal ID … is submitted]], ou créez un salon avec [[action:create text channel named … in category … topic … slowmode … sec]] et [[action:in channel … set role … permission to allow view & send]].",
              },
              {
                title: "Relier les boutons Prendre et Fermer",
                text: "Interceptez les clics avec [[trigger:when button ID … is clicked]], vérifiez [[logic:member has role …]] pour le rôle staff, puis mettez la carte à jour via [[action:update clicked message …]] ou supprimez le salon avec [[action:delete channel … reason …]].",
              },
              {
                title: "Vérifier les permissions et enregistrer",
                text: "Assurez-vous que le bot possède `Manage Channels` pour les salons dynamiques, puis testez dans le simulateur. Voir [Déclencheurs](triggers) pour les modales et composants.",
              },
            ],
          },
          {
            type: "blocks",
            caption: "Création d'un salon privé avec accès réservé au staff.",
            blocks: [
              { kind: "trigger", label: "when /… is used", detail: "ticket" },
              {
                kind: "action",
                label: "create text channel named … in category … topic … slowmode … sec",
                detail: "ticket-{user.name}",
                indent: 1,
              },
              {
                kind: "action",
                label: "in channel … set role … permission to allow view & send",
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
                  "Un bot Free inclut 1 000 exécutions par mois : chaque commande, sélection de menu ou clic de bouton compte pour une exécution. Au-delà, ajoutez 5 € de crédits prépayés (0,50 € par 1 000 exécutions) ou passez ce bot en Pro (6 €/mois, 25 000 exécutions).",
                ],
              },
              {
                id: "who-can-close",
                question: "Puis-je empêcher un membre de fermer le ticket d'un autre ?",
                answer: [
                  "Oui. Vérifiez [[logic:member has role …]] au début du déclencheur [[trigger:when button ID … is clicked]] des boutons Prendre et Fermer, et renvoyez un [[action:reply …]] éphémère aux autres membres.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};
