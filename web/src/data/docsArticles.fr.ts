/** The documentation's articles in French: a chunk of its own, loaded by the French help pages only. */
import type { DocArticles } from "./docsData.ts";

export const DOCS_FR: DocArticles = {
  "getting-started": {
    title: "Créer et héberger votre premier bot",
    summary:
      "Créez une application Discord, connectez-la à Disblock, construisez une première commande et invitez le bot sur votre serveur.",
    seoTitle: "Créer votre premier bot Discord — Docs Disblock",
    seoDescription:
      "Pas à pas : créer une application Discord, connecter son token à Disblock, construire une commande slash en blocs et inviter le bot sur votre serveur.",
    sections: [
      {
        id: "before-you-start",
        heading: "Avant de commencer",
        blocks: [
          {
            type: "p",
            text: "Il vous faut un compte Discord et un serveur où vous avez la permission **Gérer le serveur**, pour y inviter le bot. Rien d'autre : Disblock fonctionne dans votre navigateur et héberge le bot pour vous, jour et nuit.",
          },
          {
            type: "p",
            text: "Un bot Discord est une **application** qui vous appartient dans le Discord Developer Portal. Disblock ne la crée jamais à votre place : vous en restez propriétaire et pouvez l'emmener ailleurs à tout moment.",
          },
        ],
      },
      {
        id: "connect",
        heading: "Créer l'application et la connecter",
        blocks: [
          {
            type: "steps",
            items: [
              {
                title: "Connectez-vous à Disblock avec Discord",
                text: "Disblock demande seulement votre identité à Discord. Il ne lit jamais vos messages ni vos serveurs.",
              },
              {
                title: "Créez une application",
                text: "Ouvrez le [Discord Developer Portal](https://discord.com/developers/applications), cliquez sur **New Application** et donnez-lui le nom que verront vos membres.",
              },
              {
                title: "Copiez le token du bot",
                text: "Dans la page **Bot** de l'application, cliquez sur **Reset Token**, confirmez et copiez le token que Discord n'affiche qu'une fois.",
              },
              {
                title: "Collez-le dans Disblock",
                text: "Dans **Bots**, cliquez sur **Nouveau bot**, collez le token puis **Connecter**. Disblock le vérifie auprès de Discord, le chiffre et ouvre les paramètres du bot.",
              },
            ],
          },
          {
            type: "callout",
            tone: "warning",
            title: "Traitez le token comme un mot de passe",
            text: "Quiconque le détient contrôle votre bot. Ne le collez jamais dans un salon ni sur une capture d'écran. S'il fuite, réinitialisez-le dans le Developer Portal et collez le nouveau dans **Paramètres → Token du bot** : vos blocs et variables sont conservés.",
          },
        ],
      },
      {
        id: "first-command",
        heading: "Construire une première commande",
        blocks: [
          {
            type: "p",
            text: "Ouvrez la page **Blocs** du bot. Glissez un déclencheur [[trigger:quand /… est utilisée]] depuis **Commandes et clics** sur le canevas, nommez la commande, puis emboîtez un bloc [[action:répondre]] dans son emplacement `do`.",
          },
          {
            type: "blocks",
            caption: "Une commande /hello qui salue la personne qui la lance.",
            blocks: [
              { kind: "trigger", label: "quand /hello est utilisée", detail: "Dire bonjour" },
              { kind: "action", label: "répondre", detail: "Salut {user}, bienvenue !", indent: 1 },
            ],
          },
          {
            type: "p",
            text: "Envie d'aller plus vite ? **Modèles** charge un bot complet (messages de bienvenue, niveaux, rôles par réaction, modération, tickets…) que vous adaptez. Voir [l'éditeur de blocs](block-editor#templates).",
          },
        ],
      },
      {
        id: "save",
        heading: "Enregistrer : votre bot est en ligne",
        blocks: [
          {
            type: "p",
            text: "Cliquez sur **Enregistrer** ou appuyez sur `⌘/Ctrl + S`. En quelques secondes, Disblock :",
          },
          {
            type: "list",
            ordered: true,
            items: [
              "valide chaque bloc et vous montre celui qui pose problème s'il manque quelque chose ;",
              "enregistre vos commandes slash auprès de Discord ;",
              "remplace le programme dans le bot en cours d'exécution, sans le déconnecter.",
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Disblock gère les commandes slash du bot",
            text: "Désormais, les commandes enregistrées pour cette application sont celles de vos blocs. Les commandes créées ailleurs pour la même application sont remplacées à l'enregistrement.",
          },
          {
            type: "callout",
            tone: "tip",
            title: "Avec un environnement de test",
            text: "Dès que le bot a un environnement de test, l'enregistrement le met en ligne en test uniquement : l'éditeur affiche **Enregistré et en ligne en test**, et la production garde sa version jusqu'à ce que vous promouviez le test depuis la page **Environments** du bot. Restaurer une ancienne version depuis l'historique la met en ligne de la même façon.",
          },
        ],
      },
      {
        id: "invite",
        heading: "Inviter le bot sur votre serveur",
        blocks: [
          {
            type: "p",
            text: "Dans **Paramètres → Serveurs**, cliquez sur **Ajouter à un serveur**. Le lien d'invitation demande déjà les permissions dont vos blocs ont besoin, et rien de plus. Choisissez votre serveur dans Discord et autorisez.",
          },
          {
            type: "p",
            text: "Tapez `/hello` dans n'importe quel salon : votre bot répond. Si un déclencheur écoute des événements de membres ou de messages, activez d'abord ses [intents privilégiés](discord-setup#privileged-intents).",
          },
        ],
      },
    ],
  },
  "block-editor": {
    title: "Découvrir l'éditeur de blocs",
    summary:
      "Où trouver chaque chose dans l'éditeur : la palette, le canevas, le panneau latéral, les modèles, l'historique et les raccourcis.",
    seoTitle: "L'éditeur de blocs Disblock — Documentation",
    seoDescription:
      "Prenez en main l'éditeur de blocs Disblock : palette, recherche, assemblage, validation, modèles, historique, brouillons, import et raccourcis.",
    sections: [
      {
        id: "layout",
        heading: "L'organisation",
        blocks: [
          {
            type: "table",
            head: ["Zone", "À quoi elle sert"],
            rows: [
              [
                "Palette (gauche)",
                "Tous les blocs, par catégorie : commandes et clics, événements, logique, contrôle, variables, texte, nombres, listes, messages, modération… dans la langue de l'application.",
              ],
              [
                "Canevas (centre)",
                "Votre bot. Chaque pile commence par un déclencheur et s'exécute de haut en bas.",
              ],
              [
                "Panneau latéral (droite)",
                "**Valide** liste les problèmes, **Aperçu** affiche les réponses comme Discord, **Simuler** lance un déclencheur, **JSON** montre le programme, **Bloc** détaille la sélection.",
              ],
              [
                "Barre d'outils (haut)",
                "Historique, Modèles, Trouver un bloc, Aller à, Plan, Embed Builder, Import / Export, Docs et Enregistrer.",
              ],
            ],
          },
        ],
      },
      {
        id: "stacking",
        heading: "Comment les blocs s'emboîtent",
        blocks: [
          {
            type: "list",
            items: [
              "Les **déclencheurs** ont un chapeau arrondi : ils commencent une pile et rien ne s'accroche au-dessus.",
              "Les **actions** s'emboîtent les unes sous les autres et s'exécutent dans cet ordre.",
              "Les **blocs en C** ([[logic:si]], boucles, [[flow:délai de récupération]], l'emplacement `faire` d'une commande) contiennent d'autres blocs dans leur ouverture.",
              "Les **valeurs** se branchent dans les emplacements d'autres blocs, et leur forme dit ce qu'elles contiennent.",
            ],
          },
          {
            type: "table",
            head: ["Forme", "Contient"],
            rows: [
              ["Ronde", "Un texte, un nombre ou une date"],
              ["Pointue", "Vrai ou faux : une comparaison, un test"],
              ["Carrée", "Une liste ou un objet"],
            ],
          },
          {
            type: "p",
            text: "La forme d'un bloc indique où il se place : s'il ne s'emboîte pas, il n'a pas sa place là. Clic droit sur un bloc pour le dupliquer, le désactiver, le supprimer ou obtenir de l'aide.",
          },
        ],
      },
      {
        id: "find",
        heading: "Trouver un bloc rapidement",
        blocks: [
          {
            type: "p",
            text: "Appuyez sur `⌘/Ctrl + K` (ou `/`) et tapez ce que vous voulez faire : « ban », « embed », « cooldown ». La recherche tolère les fautes de frappe et insère le bloc là où vous travaillez. `⌘/Ctrl + J` saute vers un bloc déjà présent, et **Plan** (`⌘/Ctrl + Shift + O`) liste chaque déclencheur, sous-flux et variable, y compris ceux que rien n'utilise.",
          },
        ],
      },
      {
        id: "templates",
        heading: "Modèles",
        blocks: [
          {
            type: "p",
            text: "**Modèles** charge un bot complet et fonctionnel à adapter : Bienvenue et au revoir, Niveaux et XP, Rôles par réaction, Modération, Tickets de support, Tickets dynamiques, AutoMod et protection vocale, Événements et invitations, et d'autres. Modifiez textes, salons et rôles, puis enregistrez.",
          },
          {
            type: "p",
            text: "Chaque modèle porte l'étiquette **Free** ou **Starter+**. Les modèles Free ne répondent qu'aux commandes, boutons et menus : tout bot peut les enregistrer. Les modèles Starter+ utilisent des événements gateway, qui nécessitent [Starter, Pro, Ultra ou Max](plans-and-billing#plans) ; sur un bot Free ou Nano, leurs boutons sont désactivés et la fenêtre propose la version Free :",
          },
          {
            type: "table",
            head: ["Modèle Starter+", "Version Free"],
            rows: [
              [
                "Bienvenue et au revoir",
                "Vérification à l'entrée : les règles avec un bouton « J'accepte » qui donne le rôle membre",
              ],
              [
                "Niveaux et XP",
                "Niveaux par commandes : `/claim-xp` une fois par heure et `/rank`",
              ],
              [
                "Rôles par réaction",
                "Menu de rôles : un menu de sélection qui donne ou retire un rôle",
              ],
              [
                "Modération",
                "Commandes de modération : les avertissements, `/mute` et `/kick`, sans le filtre de mots",
              ],
            ],
          },
        ],
      },
      {
        id: "validation",
        heading: "La validation avant l'enregistrement",
        blocks: [
          {
            type: "p",
            text: "L'éditeur vérifie en continu votre programme par rapport aux limites de Discord. Les problèmes s'affichent sur le bloc fautif et dans l'onglet **Valide** : un champ requis vide, un nom de commande refusé par Discord, un message trop long, ou un déclencheur qui exige un [intent privilégié](discord-setup#privileged-intents). Un programme avec des erreurs ne peut pas être enregistré.",
          },
        ],
      },
      {
        id: "history",
        heading: "Brouillons, historique et import",
        blocks: [
          {
            type: "list",
            items: [
              "**Brouillons** : chaque modification est gardée au fil de votre travail, dans ce navigateur puis sur Disblock avec votre bot. Fermez l'onglet ou changez d'appareil : l'éditeur s'ouvre là où vous en étiez. Un brouillon n'est pas en ligne : votre bot change quand vous cliquez sur **Enregistrer**.",
              "**Historique** : chaque enregistrement est une version. Comparez n'importe laquelle avec l'actuelle et restaurez-la en un clic.",
              "**Import / Export** : téléchargez l'espace de travail en JSON, ou chargez-en un, pour le sauvegarder ou copier un bot.",
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Un seul onglet d'éditeur à la fois",
            text: "Modifiez un bot dans un seul onglet à la fois. Si deux onglets ou appareils l'ont changé différemment, l'éditeur garde le brouillon le plus récent et vous propose l'autre.",
          },
        ],
      },
      {
        id: "browser-assistant",
        heading: "Demander à l'assistant du navigateur",
        blocks: [
          {
            type: "p",
            text: "Si votre navigateur a un assistant compatible avec WebMCP, ouvrez les blocs d'un bot et demandez-lui ce que vous voulez : « ajoute une commande /regles », « pourquoi /ticket ne répond pas ? ». Il lit les blocs à l'écran, les modifie sous vos yeux et les essaie dans le simulateur.",
          },
          {
            type: "p",
            text: "Un message dit ce qu'il a changé, et **Annuler** revient en arrière en une fois. Il n'enregistre jamais : votre bot ne change que si vous cliquez sur **Enregistrer**. Dans Chrome, WebMCP est encore en test et s'active dans `chrome://flags`.",
          },
        ],
      },
      {
        id: "shortcuts",
        heading: "Raccourcis clavier",
        blocks: [
          {
            type: "keys",
            items: [
              { keys: ["⌘/Ctrl", "K"], label: "Trouver et insérer un bloc (aussi /)" },
              { keys: ["⌘/Ctrl", "J"], label: "Aller à un bloc du canevas" },
              { keys: ["⌘/Ctrl", "Shift", "O"], label: "Ouvrir le plan de l'espace de travail" },
              { keys: ["⌘/Ctrl", "D"], label: "Dupliquer le bloc sélectionné" },
              { keys: ["⌘/Ctrl", "E"], label: "Activer ou désactiver le bloc sélectionné" },
              { keys: ["⌘/Ctrl", "Z"], label: "Annuler" },
              { keys: ["⌘/Ctrl", "Shift", "Z"], label: "Rétablir" },
              { keys: ["⌘/Ctrl", "S"], label: "Enregistrer et déployer" },
              { keys: ["?"], label: "Afficher tous les raccourcis" },
            ],
          },
        ],
      },
    ],
  },
  triggers: {
    title: "Déclencheurs : commandes, composants et événements",
    summary:
      "Chaque pile commence par un déclencheur. Découvrez lesquels existent, ce que chacun reçoit et ce qu'il demande à Discord.",
    seoTitle: "Déclencheurs de bot Discord — Docs Disblock",
    seoDescription:
      "Commandes slash avec options, boutons, menus, modales, événements de membres et de messages, planifications et sous-flux dans Disblock.",
    sections: [
      {
        id: "overview",
        heading: "Vue d'ensemble",
        blocks: [
          {
            type: "table",
            head: ["Famille", "Exemples", "Prérequis"],
            rows: [
              [
                "Interactions",
                "[[trigger:quand /… est utilisée]], menus utilisateur et message, [[trigger:quand le bouton … est cliqué]], menus de sélection, modales",
                "Aucun : les membres les lancent",
              ],
              [
                "Événements gateway",
                "arrivée ou départ d'un membre, message contenant, réactions, bannissements, salons, rôles, vocal, sondages, AutoMod",
                "Starter, Pro, Ultra ou Max ; certains exigent un [intent privilégié](discord-setup#privileged-intents)",
              ],
              [
                "Planifications",
                "[[trigger:à intervalle de … minutes / heures / jours]]",
                "Starter, Pro, Ultra ou Max",
              ],
              [
                "Sous-flux",
                "[[flow:sous-flux …]], lancé par [[flow:lancer le sous-flux …]]",
                "Un déclencheur qui l'appelle",
              ],
            ],
          },
        ],
      },
      {
        id: "slash-commands",
        heading: "Commandes slash",
        blocks: [
          {
            type: "p",
            text: "[[trigger:quand /… est utilisée]] enregistre une commande Discord native. Donnez-lui un nom (minuscules, sans espaces), une description affichée dans le sélecteur de commandes de Discord, et choisissez **qui peut l'utiliser**. Avec [[trigger:quand /… groupe … sous-commande … est utilisée]], créez des commandes comme `/ticket open`.",
          },
          {
            type: "p",
            text: "Ajoutez des **options** dans l'emplacement `options` : texte, nombre, membre, salon, rôle, vrai/faux… chacune avec son nom. Lisez la valeur n'importe où avec `{option.NOM}`. Pour préparer et valider une commande et ses options selon les limites de Discord, essayez le [générateur de commandes slash](tools/discord-slash-command-builder) gratuit et importez-la directement dans Disblock.",
          },
          {
            type: "p",
            text: "Une option peut proposer des choix pendant la saisie. Pour une liste qui ne change pas, écrivez-la dans le champ `suggestions` de l'option. Pour la calculer, par exemple avec les articles d'une boutique enregistrés dans une variable du serveur, laissez ce champ vide et ajoutez [[trigger:quand quelqu'un écrit dans l'option …]] avec **suggérer les choix**. Ce déclencheur ne fait que lire : il accepte la logique, les valeurs et les variables, mais aucune action, et il ne compte pas comme une exécution.",
          },
          {
            type: "blocks",
            caption: "Une commande /warn avec une option membre obligatoire.",
            blocks: [
              { kind: "trigger", label: "quand /warn est utilisée", detail: "Avertir un membre" },
              { kind: "option", label: "option member", detail: "membre · requis", indent: 1 },
              {
                kind: "action",
                label: "répondre",
                detail: "{option.member} a été averti.",
                indent: 1,
              },
            ],
          },
        ],
      },
      {
        id: "command-translations",
        heading: "Traduire vos commandes",
        blocks: [
          {
            type: "p",
            text: "Discord peut montrer vos commandes à chaque membre dans la langue de son application. Cliquez sur **traductions** dans le bloc d'une commande, ou sur **Traductions** dans la barre d'outils pour voir toutes les commandes du bot, puis choisissez la **langue principale**, celle dans laquelle vos blocs sont écrits, et les langues dans lesquelles traduire, parmi celles de Discord.",
          },
          {
            type: "p",
            text: "Chaque texte a sa ligne : nom et description de la commande, options, choix, sous-commandes et entrées des menus contextuels. Entrée passe à la ligne suivante, et **À traduire seulement** ne garde que ce qui manque. Un texte sans traduction s'affiche dans la langue principale.",
          },
          {
            type: "callout",
            tone: "tip",
            title: "Ce qui ne change pas d'une langue à l'autre",
            text: "Dans vos blocs, une option garde son nom d'origine : `{option.reason}` fonctionne même pour un membre qui lit `raison`. Les réponses du bot ne sont pas traduites : elles s'affichent telles que vous les avez écrites.",
          },
        ],
      },
      {
        id: "components",
        heading: "Boutons, menus de sélection et modales",
        blocks: [
          {
            type: "p",
            text: "Les messages peuvent porter des boutons et des menus de sélection, et une commande peut ouvrir une modale. Chaque composant a un **ID** que vous choisissez. Le déclencheur correspondant s'exécute quand quelqu'un l'utilise : [[trigger:quand le bouton … est cliqué]], [[trigger:quand un choix est fait dans le menu …]], [[trigger:quand le formulaire … est envoyé]].",
          },
          {
            type: "callout",
            tone: "tip",
            title: "Les ID doivent correspondre exactement",
            text: "L'ID du bouton et celui de son déclencheur doivent être identiques. Si un clic ne fait rien, comparez-les d'abord. Lisez le choix avec `{selected}` et les champs de modale avec `{modal.ID}`.",
          },
          {
            type: "p",
            text: "Les **menus contextuels** apparaissent quand un membre fait un clic droit sur un utilisateur ou un message, sous **Applications** : [[trigger:quand … est choisi dans le menu d'un membre]] et [[trigger:quand … est choisi dans le menu d'un message]].",
          },
        ],
      },
      {
        id: "gateway-events",
        heading: "Événements gateway",
        blocks: [
          {
            type: "p",
            text: "Les déclencheurs d'événements s'exécutent seuls quand il se passe quelque chose sur un serveur : un membre arrive ou part, un message contient un mot, une réaction est ajoutée, un membre est banni, un salon ou un rôle est créé, un état vocal change, un sondage reçoit un vote, AutoMod agit…",
          },
          {
            type: "p",
            text: "En vocal, [[trigger:quand un membre rejoint le salon vocal …]] et [[trigger:quand un membre quitte le salon vocal …]] s'exécutent une fois, quand le membre se connecte ou se déconnecte, pas quand il coupe son micro. Avec un salon, ils s'exécutent aussi pour un membre qui vient d'un autre salon ou qui y va. [[trigger:quand un membre passe dans le salon vocal …]] donne le salon d'où il vient dans `{voice.previous_channel}`.",
          },
          {
            type: "p",
            text: "Pour donner à chaque membre son propre salon vocal, choisissez un salon à rejoindre dans [[trigger:quand un membre rejoint le salon vocal …]] et placez [[action:créer un salon vocal temporaire …]] dessous. Le bot crée le salon, y déplace le membre et le supprime quand il n'y a plus personne, bots compris. Un salon vidé pendant que votre bot était hors ligne est supprimé dans la minute qui suit son retour.",
          },
          {
            type: "p",
            text: "Disblock ne demande à Discord que les événements utilisés par vos blocs. Deux familles sont **privilégiées** et doivent aussi être activées dans le Developer Portal : les événements de membres ([[trigger:quand un membre arrive]], [[trigger:quand un membre part]], [[trigger:quand les rôles ou le profil d'un membre changent]]) et le contenu des messages ([[trigger:quand un message contient]], [[trigger:quand un message est modifié]]). Voir [les intents](discord-setup#privileged-intents).",
          },
          {
            type: "p",
            text: "Les déclencheurs d'événements demandent une connexion à Discord qui reste ouverte : ils font partie de ces [offres](plans-and-billing#plans) : Starter, Pro, Ultra et Max. Un bot Free ou Nano répond aux commandes, boutons, menus et modales, et ne peut pas enregistrer de déclencheur d'événement.",
          },
        ],
      },
      {
        id: "schedules",
        heading: "Planifications",
        blocks: [
          {
            type: "p",
            text: "[[trigger:à intervalle de … minutes / heures / jours]] exécute une pile à intervalle régulier : un message quotidien, une remise à zéro hebdomadaire des points, un rappel. [[trigger:tous les jours à …]] part plutôt à une heure locale : tous les jours, certains jours de la semaine ou un jour du mois, dans le fuseau de votre choix. Les déclencheurs planifiés font partie de ces [offres](plans-and-billing#plans) : Starter, Pro, Ultra et Max. Un bot Free ou Nano ne peut pas enregistrer un programme qui en contient.",
          },
        ],
      },
      {
        id: "subflows",
        heading: "Sous-flux",
        blocks: [
          {
            type: "p",
            text: "Un [[flow:sous-flux …]] est une pile nommée, écrite une fois et lancée depuis plusieurs déclencheurs avec [[flow:lancer le sous-flux …]], par exemple les mêmes étapes de journalisation après chaque commande de modération. Le **Plan** montre quels déclencheurs utilisent chaque sous-flux.",
          },
        ],
      },
    ],
  },
  "logic-and-variables": {
    title: "Logique et variables sauvegardées",
    summary:
      "Prenez des décisions avec des conditions, mémorisez des valeurs par membre, salon ou serveur, limitez avec des cooldowns et appelez des API web.",
    seoTitle: "Logique, variables et cooldowns — Docs Disblock",
    seoDescription:
      "Conditions, comparaisons, vérifications de rôle et boucles ; points par membre ou par serveur ; cooldowns et requêtes HTTPS dans votre bot Disblock.",
    sections: [
      {
        id: "conditions",
        heading: "Conditions",
        blocks: [
          {
            type: "p",
            text: "[[logic:si / sinon]] n'exécute des blocs que si une condition est vraie. Construisez les conditions avec des comparaisons (`=`, `≠`, `<`, `≥`…), des tests sur le texte, [[logic:et / ou / non]], [[logic:le membre a le rôle …]] et [[logic:le membre peut …]]. **Nombres**, **Texte** et **Listes** contiennent nombres aléatoires, calculs et listes ; **Contrôle** contient les boucles, [[flow:attendre]] et [[flow:arrêter ici]].",
          },
          {
            type: "blocks",
            caption: "Seuls les membres avec le rôle Staff peuvent fermer un ticket.",
            blocks: [
              { kind: "trigger", label: "quand /close est utilisée", detail: "Fermer ce ticket" },
              { kind: "logic", label: "si", detail: "le membre a le rôle Staff", indent: 1 },
              { kind: "action", label: "répondre", detail: "Ticket fermé.", indent: 2 },
            ],
          },
        ],
      },
      {
        id: "variables",
        heading: "Les variables et leur portée",
        blocks: [
          {
            type: "p",
            text: "Une variable a un nom et une portée, choisie dans le menu du bloc. La portée décide qui partage la valeur et combien de temps elle vit :",
          },
          {
            type: "table",
            head: ["Portée", "Durée de vie", "Dans un message"],
            rows: [
              ["cette exécution", "Jusqu'à la fin de l'exécution", "`{var:NOM}`"],
              ["ce membre", "Permanente, une valeur par membre et par serveur", "`{member:NOM}`"],
              [
                "cet utilisateur",
                "Permanente, une valeur par utilisateur, sur tous les serveurs",
                "`{user:NOM}`",
              ],
              ["ce serveur", "Permanente, une valeur par serveur", "`{guild:NOM}`"],
              ["ce salon", "Permanente, une valeur par salon", "`{channel:NOM}`"],
              ["ce message", "Permanente, une valeur par message", "`{message:NOM}`"],
              ["tout le bot", "Permanente, une valeur pour tous les serveurs", "`{bot:NOM}`"],
            ],
          },
          {
            type: "p",
            text: "Toutes sauf celles d'une exécution sont des **variables sauvegardées** : elles survivent aux redémarrages, aux déploiements et aux nouvelles versions de votre programme. Utilisez-les pour des points, des niveaux, des compteurs ou un numéro de ticket. `{server:NOM}`, l'ancien nom de `{guild:NOM}`, fonctionne toujours.",
          },
          {
            type: "callout",
            tone: "note",
            title: "Limite de l'offre Free",
            text: "Un bot Free garde jusqu'à 5 variables sauvegardées, comptées par portée et par nom, quel que soit le nombre de membres ou de salons qui s'en servent. Les variables d'exécution ne comptent pas. Nano en garde 25, Starter 100 ; Pro, Ultra et Max suppriment la limite. Voir [les offres](plans-and-billing#plans).",
          },
        ],
      },
      {
        id: "cooldowns",
        heading: "Cooldowns",
        blocks: [
          {
            type: "p",
            text: "[[flow:délai de récupération … pendant … secondes]] limite la fréquence d'un flux. Choisissez une portée (par membre, par salon ou par serveur, par exemple) et un nom, puis placez dans son emplacement `s'il est encore actif` ce qui se passe pendant le cooldown, souvent une réponse éphémère. À l'intérieur, `{cooldown.remaining}` donne les secondes restantes et `{cooldown.until}` un compte à rebours Discord.",
          },
          {
            type: "blocks",
            caption: "Une récompense quotidienne, au plus une fois par 24 heures et par membre.",
            blocks: [
              {
                kind: "trigger",
                label: "quand /daily est utilisée",
                detail: "Récupérer sa récompense",
              },
              {
                kind: "flow",
                label: "délai de récupération daily de ce membre",
                detail: "86400 s",
                indent: 1,
              },
              {
                kind: "action",
                label: "répondre",
                detail: "Reviens {cooldown.until}",
                indent: 2,
              },
              { kind: "variable", label: "ajouter à coins de ce membre", detail: "50", indent: 1 },
            ],
          },
        ],
      },
      {
        id: "http",
        heading: "Appeler une API web",
        blocks: [
          {
            type: "p",
            text: "Le bloc [[flow:HTTP]] de **HTTP et webhooks** envoie une requête à une adresse HTTPS externe et rend sa réponse disponible aux blocs suivants : `{http.status}`, `{http.ok}`, `{http.body}` et `{http.json.CHEMIN}` pour lire un champ d'une réponse JSON.",
          },
        ],
      },
    ],
  },
  "messages-and-placeholders": {
    title: "Messages, embeds et placeholders",
    summary:
      "Répondez, envoyez, réagissez et écrivez en MP ; concevez des embeds ; et remplissez vos textes de valeurs dynamiques grâce aux placeholders.",
    seoTitle: "Messages, embeds et placeholders Discord — Docs Disblock",
    seoDescription:
      "Envoyez réponses et messages, créez des embeds avec boutons et utilisez des placeholders comme {user}, {option.NOM} ou {member:points} dans votre bot Disblock.",
    sections: [
      {
        id: "sending",
        heading: "Répondre et envoyer",
        blocks: [
          {
            type: "list",
            items: [
              "[[action:répondre]] répond à l'interaction qui a lancé le flux. Cochez **ephemeral** pour que seul le membre voie la réponse.",
              "[[action:envoyer]] publie un message dans le salon de votre choix, par exemple un salon de bienvenue.",
              "[[action:réagir avec]] ajoute un emoji au message déclencheur ; d'autres blocs envoient un MP, modifient ou suppriment des messages, les épinglent ou ouvrent des fils.",
            ],
          },
          {
            type: "p",
            text: "Le texte des messages accepte le Markdown de Discord : gras, titres, citations, blocs de code, spoilers. L'[aperçu de mise en forme](tools/discord-text-formatting) gratuit montre le rendu d'un message et liste chaque syntaxe.",
          },
        ],
      },
      {
        id: "embeds",
        heading: "Embeds et composants",
        blocks: [
          {
            type: "p",
            text: "Les embeds sont les cartes enrichies avec barre de couleur, titre, champs et images. Ouvrez **Embed Builder** dans la barre d'outils de l'éditeur pour en concevoir un visuellement, vérifiez-le dans **Aperçu**, puis insérez-le. Ajoutez boutons et menus de sélection avec les blocs **Boutons, menus et formulaires**, et gérez-les avec leurs [déclencheurs](triggers#components). Pour en préparer un sans vous connecter, le [créateur d'embeds](tools/discord-embed-builder) gratuit exporte le JSON de Discord et ouvre l'embed dans Disblock ; le [créateur de composants](tools/discord-components-builder) assemble boutons et menus de sélection, et le [sélecteur de couleur](tools/discord-color-picker) vérifie les couleurs en thème sombre et clair.",
          },
          {
            type: "p",
            text: "Pour une mise en page plus libre, les blocs **Mise en page** se placent dans l'emplacement des boutons et menus d'un message : texte, section avec une image ou un bouton à côté, galerie d'images, séparateur, et conteneur coloré qui les regroupe avec vos boutons et menus. Le texte du message s'affiche en premier.",
          },
          {
            type: "list",
            items: [
              "Discord refuse un embed ou un sondage dans le même message qu'un bloc de mise en page ; l'éditeur le signale avant l'enregistrement.",
              "Un message contient au plus 40 composants et 4 000 caractères en tout, en comptant ce que contiennent les conteneurs et les sections.",
              "Un message envoyé avec une mise en page en garde une : modifier ses boutons, ses menus ou sa mise en page remplace tout ce qu'il affiche, et il ne peut plus jamais recevoir d'embed. Un message simple peut devenir une mise en page.",
              "Pour modifier un tel message par son ID, utilisez aussi des blocs de mise en page : avec un texte seul, Discord refuse la modification.",
            ],
          },
        ],
      },
      {
        id: "warnings",
        heading: "Avertissements",
        blocks: [
          {
            type: "p",
            text: "[[action:avertir le membre …]] garde un avertissement contre un membre, avec sa raison, sa date et son auteur. [[variable:nombre d'avertissements de …]] les compte, y compris celui donné juste avant dans la même exécution : comparez-le à 3 pour exclure ou expulser au troisième. [[variable:avertissements de … sous forme de …]] donne la liste, prête pour [[action:afficher la liste … par pages]].",
          },
          {
            type: "list",
            items: [
              "L'événement doit citer le membre : celui qui l'a déclenché, sa cible, ou un membre donné dans une option, un menu, un formulaire ou le texte du message. Vous pouvez aussi choisir un membre dans le bloc.",
              "Chaque avertissement a un numéro, affiché dans la liste. [[action:effacer l'avertissement numéro …]] l'utilise, et [[action:effacer tous les avertissements de …]] repart de zéro.",
              "Les avertissements appartiennent à un serveur, et un membre peut y en avoir jusqu'à 100. Ils sont inclus dans toutes les offres et ne comptent pas comme des variables sauvegardées.",
              "Deux modérateurs peuvent avertir le même membre en même temps : les deux avertissements sont comptés.",
              "Un membre averti à cause de son propre message n'a pas de modérateur sur l'avertissement : c'est le bot qui l'a donné.",
            ],
          },
        ],
      },
      {
        id: "questions-and-lists",
        heading: "Questions et longues listes",
        blocks: [
          {
            type: "p",
            text: "[[action:demander de confirmer]] affiche une question avec deux boutons, par exemple avant un bannissement, et exécute les actions que vous placez sous celui qui est cliqué. [[action:afficher la liste … par pages]] répond avec une liste et des boutons pour changer de page, par exemple un classement ou une boutique. Vous n'ajoutez ni bouton ni déclencheur : Disblock crée ces boutons et y répond.",
          },
          {
            type: "list",
            items: [
              "Les deux ont besoin de quelqu'un pour cliquer : ils fonctionnent après une commande, un bouton, un menu ou un formulaire.",
              "Seule la personne qui a lancé la commande peut utiliser ces boutons, pendant 15 minutes. Une question reçoit une seule réponse, même avec un double clic, et un redémarrage du bot ne la perd pas.",
              "L'exécution se termine quand elle demande de confirmer, même dans une condition ou une boucle : placez tout ce qui suit sous l'un des deux boutons. Les options, la cible et les variables de cette exécution sont toujours là ; les variables sauvegardées sont relues.",
              "Le clic compte comme une deuxième exécution. Changer de page n'exécute rien et ne compte pas.",
              "Si vous modifiez cette commande avant la réponse, rien n'est fait et le bot demande de la relancer.",
              "Les ID de composants qui commencent par `disblock:` sont réservés à ces boutons.",
            ],
          },
        ],
      },
      {
        id: "cloud",
        heading: "Les images de votre Cloud",
        blocks: [
          {
            type: "p",
            text: "Ouvrez **Cloud** dans la barre latérale pour importer vos images une seule fois et les afficher dans les messages de tous vos bots. Les formats PNG, JPEG, WebP et les autres que lit votre navigateur sont acceptés, sauf le SVG ; elles sont réduites à 2048 pixels, et une image animée ne garde que sa première image.",
          },
          {
            type: "list",
            items: [
              "Pour l'image, la miniature, l'icône de l'auteur ou du pied d'un embed, cliquez sur le champ, puis sur **Choisir dans mon Cloud**. L'Embed Builder et l'éditeur d'images ont le même bouton.",
              "Le bot envoie l'image en fichier avec son message : aucun lien public n'y mène, et le bot d'un autre compte ne peut pas l'utiliser.",
              "Supprimer une image vous indique quels bots l'affichent. Leurs prochains messages partent sans elle.",
            ],
          },
          {
            type: "p",
            text: "L'espace de votre compte dépend des [offres](plans-and-billing#plans) de ses bots.",
          },
        ],
      },
      {
        id: "placeholders",
        heading: "Placeholders",
        blocks: [
          {
            type: "p",
            text: "Tous les champs de texte acceptent des placeholders entre accolades, remplacés à l'exécution du bloc. Tapez `{` et l'éditeur propose ceux qui existent à cet endroit du flux : les options de la commande, vos variables, ce qu'un bloc précédent a créé. Les flèches et **Entrée** en insèrent un. Les plus utilisés sont :",
          },
          {
            type: "table",
            head: ["Placeholder", "Devient"],
            rows: [
              ["`{user}`", "Une mention du membre qui a lancé le flux"],
              ["`{user.name}`, `{user.id}`", "Son nom, son ID"],
              ["`{target}`", "L'utilisateur ciblé par un menu ou un événement de membre"],
              ["`{channel}`, `{channel.name}`", "Le salon courant, en lien ou en nom"],
              ["`{message.content}`", "Le texte du message déclencheur"],
              ["`{option.NOM}`", "La valeur d'une option de commande"],
              ["`{selected}`, `{modal.ID}`", "Le choix d'un menu, un champ de modale"],
              ["`{var:NOM}`, `{member:NOM}`, `{guild:NOM}`", "La valeur d'une variable"],
              [
                "`{created.channel}`, `{created.role}`",
                "Un salon ou un rôle créé plus tôt dans le flux",
              ],
              ["`{now.unix}`", "L'heure, pour les horodatages Discord comme `<t:{now.unix}:R>`"],
            ],
          },
          {
            type: "p",
            text: "L'éditeur souligne un placeholder qui ne peut pas fonctionner et dit pourquoi : un nom mal écrit, une option que la commande n'a pas, une valeur créée par un bloc placé plus loin. **Parfois vide** signale ceux qui peuvent manquer, comme `{member:NOM}` en message privé. Rien n'empêche d'enregistrer : ce sont des avertissements.",
          },
          {
            type: "p",
            text: "Le [générateur de timestamps](tools/discord-timestamp-generator) gratuit montre les sept styles `<t:…>` et ce que les membres voient pour chacun.",
          },
        ],
      },
      {
        id: "mentions",
        heading: "Des mentions sûres",
        blocks: [
          {
            type: "callout",
            tone: "note",
            title: "Pas de ping surprise",
            text: "Les valeurs venant des membres (options, contenu de message, champs de modale) peuvent mentionner des utilisateurs, mais jamais `@everyone`, `@here` ni un rôle. Quelqu'un qui tape `@everyone` dans votre commande ne peut pas faire pinger tout le serveur à votre bot.",
          },
        ],
      },
    ],
  },
  "testing-and-activity": {
    title: "Tester, simuler et suivre l'activité",
    summary:
      "Essayez vos flux avant vos membres, enregistrez des scénarios de test, puis suivez chaque exécution et erreur depuis la page Activité.",
    seoTitle: "Tester et déboguer votre bot Discord — Docs Disblock",
    seoDescription:
      "Simulez des déclencheurs sans Discord, enregistrez des scénarios de test, prévisualisez les réponses et lisez le journal de votre bot Disblock.",
    sections: [
      {
        id: "simulate",
        heading: "Simuler sans Discord",
        blocks: [
          {
            type: "p",
            text: "Dans le panneau latéral de l'éditeur, **Simuler** exécute un déclencheur de l'espace de travail, même non enregistré, avec des valeurs d'exemple : qui l'a lancé, les options, le message. Vous voyez chaque étape, les variables écrites et les réponses, affichées comme dans Discord. Rien n'est envoyé à Discord et les variables sauvegardées ne sont pas modifiées.",
          },
        ],
      },
      {
        id: "scenarios",
        heading: "Scénarios de test",
        blocks: [
          {
            type: "p",
            text: "Enregistrez une simulation comme **scénario** avec le texte que la réponse doit contenir. Rejouez-les tous après une modification pour repérer une régression en un clic. Les scénarios sont gardés dans ce navigateur.",
          },
        ],
      },
      {
        id: "activity",
        heading: "La page Activité",
        blocks: [
          {
            type: "p",
            text: "Chaque exécution réelle est journalisée : le déclencheur, l'heure, la durée et, en cas d'échec, l'erreur. Filtrez par statut ou par déclencheur, ou cherchez un message d'erreur. Au-dessus du journal, les statistiques montrent le total d'exécutions, le taux de réussite, la latence moyenne et p95, les exécutions par jour et vos déclencheurs les plus actifs.",
          },
          {
            type: "p",
            text: "La **Vue d'ensemble** du bot montre son état de connexion et ses cinq dernières exécutions d'un coup d'œil.",
          },
        ],
      },
      {
        id: "reading-errors",
        heading: "Lire une erreur",
        blocks: [
          {
            type: "list",
            items: [
              "**Missing Permissions** ou **403** : il manque une permission au bot dans ce salon, ou son rôle est sous celui qu'il gère. Voir [les permissions](discord-setup#permissions).",
              "**Unknown Channel / Role / Message** : un ID dans un bloc désigne quelque chose de supprimé, ou d'un autre serveur.",
              "**monthly DCU limit reached** : le bot a utilisé ses DCU du mois. Voir [les offres](plans-and-billing#limits).",
            ],
          },
        ],
      },
      {
        id: "outgoing-webhooks",
        heading: "Être prévenu sur votre serveur",
        blocks: [
          {
            type: "p",
            text: "**Paramètres → Webhooks sortants** liste les adresses que Disblock appelle quand quelque chose arrive au bot : un déploiement réussi ou échoué, les erreurs regroupées toutes les 5 minutes, un token refusé par Discord, la limite de DCU du mois ou une suspension. **Envoyer un test** essaie l'adresse tout de suite.",
          },
          {
            type: "p",
            text: "Chaque requête est un POST JSON signé au format [Standard Webhooks](https://www.standardwebhooks.com), dont les bibliothèques vérifient la signature avec le secret affiché à la création du webhook. Votre serveur a 10 secondes pour répondre avec un statut 2xx.",
          },
          {
            type: "p",
            text: "Sinon, Disblock réessaie jusqu'à 6 fois en un jour et demi. **Voir les envois** montre ce que votre serveur a répondu, et **Renvoyer** répète un envoi. Après 3 jours sans succès, le webhook est désactivé jusqu'à ce que vous le réactiviez.",
          },
        ],
      },
    ],
  },
  "discord-setup": {
    title: "Intents, permissions et interactions HTTP",
    summary:
      "Invitez le bot avec les bonnes permissions, activez les intents privilégiés, et réglez présence, token et interactions HTTP.",
    seoTitle: "Intents, permissions et endpoint Discord — Docs Disblock",
    seoDescription:
      "Activez les intents Server Members et Message Content, corrigez la hiérarchie des rôles, configurez l'endpoint d'interactions et le token du bot.",
    sections: [
      {
        id: "invite",
        heading: "Inviter le bot",
        blocks: [
          {
            type: "p",
            text: "**Paramètres → Serveurs → Ajouter à un serveur** ouvre l'écran d'invitation de Discord avec les permissions requises par vos blocs, listées sous **Permissions incluses**. Après avoir ajouté des blocs qui en demandent davantage (modération, gestion des salons…), réinvitez le bot avec le nouveau lien : Discord met ses permissions à jour.",
          },
        ],
      },
      {
        id: "privileged-intents",
        heading: "Intents privilégiés",
        blocks: [
          {
            type: "p",
            text: "Discord masque certains événements tant que l'application ne les active pas. **Paramètres → Intents privilégiés** indique, pour chacun, si vos déclencheurs en ont besoin et s'il est activé sur Discord :",
          },
          {
            type: "table",
            head: ["Intent", "Requis par"],
            rows: [
              [
                "Server Members Intent",
                "arrivée d'un membre, départ d'un membre, mise à jour des rôles ou du profil",
              ],
              ["Message Content Intent", "message contenant, message modifié"],
            ],
          },
          {
            type: "steps",
            items: [
              {
                title: "Ouvrez la page du bot",
                text: "Cliquez sur **Ouvrir les intents du bot**, ou allez dans la page **Bot** de votre application dans le Developer Portal.",
              },
              {
                title: "Activez les intents",
                text: "Sous **Privileged Gateway Intents**, activez ceux marqués **Requis par les déclencheurs**, puis **Save Changes**.",
              },
              {
                title: "Actualisez le statut",
                text: "De retour dans Disblock, cliquez sur **Actualiser le statut**. Le bot se reconnecte avec les nouveaux intents.",
              },
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Bots présents sur 100 serveurs ou plus",
            text: "Au-delà de 100 serveurs, Discord exige une vérification avant d'accorder les intents privilégiés. Les bots plus petits les activent simplement.",
          },
        ],
      },
      {
        id: "permissions",
        heading: "Permissions et ordre des rôles",
        blocks: [
          {
            type: "p",
            text: "Un bot ne peut donner, retirer ou modérer que les rôles placés **sous son propre rôle**. Dans **Paramètres du serveur → Rôles**, glissez le rôle du bot au-dessus des rôles qu'il gère. Les permissions spécifiques aux salons s'appliquent aussi : si le bot ne peut pas voir un salon ou y écrire, il ne peut pas y publier. Le [calculateur de permissions](tools/discord-permissions-calculator) gratuit traduit un entier de permissions en droits accordés, et inversement.",
          },
        ],
      },
      {
        id: "http-interactions",
        heading: "Interactions HTTP",
        blocks: [
          {
            type: "p",
            text: "Discord peut livrer commandes, boutons, menus et modales à une adresse web plutôt qu'à la connexion en direct du bot. Disblock donne à chaque bot sa propre adresse et vérifie la signature de chaque requête.",
          },
          {
            type: "steps",
            items: [
              {
                title: "Copiez l'endpoint",
                text: "Dans **Paramètres → Interactions HTTP**, cliquez sur **Copier l'URL**.",
              },
              {
                title: "Collez-le dans Discord",
                text: "Dans la page **General Information** de l'application, collez-le dans **Interactions Endpoint URL** et enregistrez.",
              },
              {
                title: "Laissez Discord le vérifier",
                text: "Discord vérifie l'adresse immédiatement. Une fois acceptée, les interactions passent par elle.",
              },
            ],
          },
        ],
      },
      {
        id: "presence",
        heading: "Présence, hébergement et token",
        blocks: [
          {
            type: "list",
            items: [
              "**Présence du bot** : choisissez En ligne, Inactif, Ne pas déranger ou Invisible, et une activité comme « Regarde les tickets du serveur ». Elle s'applique en direct et survit aux redémarrages. La choisir demande Starter, Pro, Ultra ou Max.",
              "**Hébergement** : démarrez ou arrêtez le bot depuis son en-tête. Un bot arrêté se déconnecte et ne répond plus.",
              "**Token du bot** : après l'avoir réinitialisé dans le Developer Portal, collez le nouveau ici. Blocs et variables sont conservés.",
            ],
          },
        ],
      },
    ],
  },
  "plans-and-billing": {
    title: "Offres, limites et facturation",
    summary:
      "Ce que comprennent Free, Nano, Starter, Pro, Ultra et Max, ce qu'est un DCU, comment fonctionnent les crédits, et comment gérer un abonnement.",
    seoTitle: "Offres, limites et facturation de Disblock — Documentation",
    seoDescription:
      "Offres de Disblock, de Free à Max : DCU par mois, serveurs, variables, événements et tâches planifiées, crédits, changement et résiliation.",
    sections: [
      {
        id: "plans",
        heading: "Free, Nano, Starter, Pro, Ultra et Max",
        blocks: [
          {
            type: "p",
            text: "Les offres s'appliquent **par bot** : vous pouvez garder un bot en Free et en passer un autre à une offre payante. Chaque compte héberge jusqu'à 3 bots Free ; les bots payants ne comptent pas.",
          },
          {
            type: "table",
            head: ["", "Free", "Nano", "Starter", "Pro", "Ultra", "Max"],
            rows: [
              ["Prix par mois", "0 €", "1,99 €", "3,99 €", "7,99 €", "15,99 €", "31,99 €"],
              ["Prix par an", "0 €", "20 €", "40 €", "80 €", "160 €", "320 €"],
              ["Déclencheurs", "Interactions", "Interactions", "Tous", "Tous", "Tous", "Tous"],
              ["DCU par mois", "1 000", "5 000", "10 000", "25 000", "60 000", "150 000"],
              ["Serveurs", "50", "100", "250", "1 000", "5 000", "25 000"],
              [
                "Variables sauvegardées",
                "5",
                "25",
                "100",
                "Illimitées",
                "Illimitées",
                "Illimitées",
              ],
              [
                "Historique d'exécution",
                "7 jours",
                "7 jours",
                "14 jours",
                "30 jours",
                "90 jours",
                "180 jours",
              ],
              [
                "Versions du programme",
                "10 dernières",
                "20 dernières",
                "30 dernières",
                "50 dernières",
                "Toutes",
                "Toutes",
              ],
              ["Images Cloud", "20 Mo", "+ 100 Mo", "+ 500 Mo", "+ 5 Go", "+ 20 Go", "+ 50 Go"],
              ["Statut personnalisé", "—", "—", "Inclus", "Inclus", "Inclus", "Inclus"],
              ["Pied « Made with Disblock »", "Oui", "—", "—", "—", "—", "—"],
              ["Webhooks sortants", "1", "1", "2", "3", "10", "25"],
              ["Support prioritaire", "—", "—", "—", "—", "Inclus", "Inclus"],
            ],
          },
          {
            type: "p",
            text: "Les **interactions** sont les commandes slash, les menus contextuels, les boutons, les menus de sélection et les modales. **Tous** ajoute les événements gateway (arrivées de membres, messages, réactions, bannissements…) et les tâches planifiées. Prix TTC ; le prix annuel offre deux mois. Le montant et les conditions de renouvellement sont confirmés par Stripe avant le paiement.",
          },
        ],
      },
      {
        id: "limits",
        heading: "Comment fonctionnent les limites",
        blocks: [
          {
            type: "list",
            items: [
              "Une exécution, chaque fois qu'un déclencheur se lance, coûte **1 DCU** (Disblock Compute Unit), quoi qu'il fasse. Chaque grande image dessinée s'y ajoute : 1 DCU au-delà de 500 000 pixels, comme 1280 × 720, et 2 au-delà de 2 millions, comme 2048 × 2048. L'éditeur d'image indique le coût de chaque taille.",
              "Quand un bot atteint ses DCU du mois, il utilise les [crédits](plans-and-billing#credits) de votre compte. Sans crédits, ou au-delà du plafond mensuel de crédits fixé pour ce bot, les nouvelles exécutions sont refusées jusqu'au mois suivant, et le journal d'activité affiche **monthly DCU limit reached**.",
              "Enregistrer un programme qui exige une offre supérieure (un déclencheur d'événement ou une planification en dessous de Starter, ou plus de variables sauvegardées que l'offre n'en garde) est refusé : l'éditeur sélectionne le bloc et propose de **passer ce bot à une offre payante**.",
              "Le Cloud appartient à votre compte : 20 Mo et 50 images, auxquels chaque bot payant ajoute son espace (Nano 100 Mo, Starter 500 Mo, Pro 5 Go, Ultra 20 Go, Max 50 Go). À la fin d'une offre, vos images sont gardées et restent affichées ; seuls les nouveaux imports attendent qu'il y ait de la place.",
              "Un bot présent sur plus de serveurs que son offre n'en autorise répond aux commandes par un avertissement et ignore les événements tant qu'il n'est pas passé à une offre supérieure ou n'a pas quitté de serveurs. Le nombre est mis à jour toutes les heures.",
              "Les bots créés avant les offres gardent leurs déclencheurs d'événements en Free pendant 30 jours ; la vue d'ensemble du bot affiche la date.",
              "Un bot Free ajoute **Made with Disblock** en pied du dernier embed de chaque message, sauf si vous donnez un pied à cet embed, et en petite dernière ligne d'un message fait avec des blocs de mise en page ; les messages en texte simple ne changent pas. L'aperçu et le simulateur de l'éditeur l'affichent.",
              "Un bot Free affiche aussi **Made by Disblock** à la fin de sa bio, après votre propre texte, et comme statut quand il en a un. Passer le bot à une offre payante retire toutes les mentions.",
            ],
          },
          {
            type: "callout",
            tone: "note",
            title: "Vérifié par le serveur",
            text: "Les limites sont appliquées par les serveurs de Disblock, pas par le navigateur : ce que montre le tableau de bord correspond toujours à ce que le bot peut faire.",
          },
        ],
      },
      {
        id: "credits",
        heading: "Crédits",
        blocks: [
          {
            type: "p",
            text: "Les crédits sont prépayés et partagés par tous les bots de votre compte. Ajoutez 5 €, 10 € ou 20 € depuis **Compte → Crédits et consommation**. Quand un bot dépasse ses DCU du mois, il en achète 1 000 de plus pour 0,50 €, autant de fois que nécessaire. Rien n'est facturé après coup : sans crédits, le bot s'arrête à sa limite.",
          },
          {
            type: "p",
            text: "La même page affiche votre solde, chaque recharge et chaque achat, et les DCU de chaque bot ce mois-ci.",
          },
          {
            type: "p",
            text: "Pour éviter qu'un bot vide vos crédits, fixez un **Plafond mensuel de crédits** sur sa page Facturation, par pas de 0,50 €. Une fois le plafond atteint, le bot s'arrête jusqu'au mois suivant même s'il vous reste des crédits, et le journal d'activité l'indique ; relever le plafond le relance tout de suite. Avec un plafond de 0, il n'utilise jamais de crédits. Sans plafond, seul votre solde le limite.",
          },
        ],
      },
      {
        id: "upgrade",
        heading: "Passer un bot à une offre payante",
        blocks: [
          {
            type: "steps",
            items: [
              { title: "Ouvrez la page Facturation du bot", text: "Depuis le menu du bot." },
              {
                title: "Choisissez une période",
                text: "Mensuelle, ou annuelle pour deux mois offerts.",
              },
              {
                title: "Choisissez Nano, Starter, Pro, Ultra ou Max",
                text: "Payez sur la page sécurisée de Stripe. L'offre s'applique dès que Stripe confirme le paiement.",
              },
            ],
          },
        ],
      },
      {
        id: "manage",
        heading: "Changer d'offre, factures et résiliation",
        blocks: [
          {
            type: "p",
            text: "**Gérer l'abonnement** ouvre le portail client de Stripe : changez l'offre d'un bot, téléchargez vos factures, changez de carte, de période ou résiliez. Un abonnement résilié reste actif jusqu'à la fin de la période payée, et vous pouvez le reprendre d'ici là. Si un paiement échoue, le bot fonctionne en Free jusqu'à régularisation.",
          },
        ],
      },
    ],
  },
  "security-and-data": {
    title: "Sécurité et données personnelles",
    summary:
      "Comment Disblock protège le token de votre bot et vos serveurs, ce qui reste dans votre navigateur, et comment exporter ou supprimer vos données.",
    seoTitle: "Sécurité, confidentialité et export — Docs Disblock",
    seoDescription:
      "Comment Disblock chiffre les tokens de bot, limite les intents et les mentions, et vous permet d'exporter ou de supprimer votre compte.",
    sections: [
      {
        id: "token",
        heading: "Le token de votre bot",
        blocks: [
          {
            type: "p",
            text: "Les tokens sont chiffrés en AES-256-GCM, liés à leur bot, avant d'être stockés. Ils servent uniquement à connecter votre bot à Discord et ne sont jamais renvoyés au navigateur, pas même à vous.",
          },
        ],
      },
      {
        id: "least-privilege",
        heading: "Le moindre privilège",
        blocks: [
          {
            type: "list",
            items: [
              "Le bot se connecte avec uniquement les événements Discord utilisés par ses blocs.",
              "Le lien d'invitation demande uniquement les permissions utilisées par ses blocs.",
              "Les valeurs saisies par les membres ne peuvent jamais pinger `@everyone`, `@here` ni des rôles.",
            ],
          },
        ],
      },
      {
        id: "browser-data",
        heading: "Ce qui reste dans votre navigateur",
        blocks: [
          {
            type: "p",
            text: "L'éditeur garde préférences du canevas, index de recherche des blocs et scénarios de test dans le stockage de votre navigateur, et rien de tout cela n'est envoyé à Disblock. Les brouillons y sont aussi, ainsi que sur Disblock avec votre bot, jusqu'à ce que vous les enregistriez ou les abandonniez. Effacer les données du navigateur supprime les copies locales ; brouillons, programmes enregistrés et historique restent sur le serveur.",
          },
        ],
      },
      {
        id: "export-delete",
        heading: "Exporter ou supprimer vos données",
        blocks: [
          {
            type: "list",
            items: [
              "**Compte → Exporter vos données** télécharge une copie JSON de votre compte, bots, programmes, historique d'exécutions, variables sauvegardées, webhooks sortants et accès à l'API. Les tokens et les secrets ne sont jamais inclus. Elle contient aussi des liens vers vos images Cloud, valables 7 jours.",
              "**Paramètres → Retirer le bot** arrête l'hébergement d'un bot et supprime ses commandes slash de Discord. L'application reste à vous dans le Developer Portal.",
              "**Compte → Supprimer le compte** efface définitivement votre compte, vos bots, programmes, journaux et variables, et résilie d'abord tout abonnement. C'est irréversible. Vos images Cloud sont supprimées aussi.",
            ],
          },
          {
            type: "p",
            text: "La [politique de confidentialité](privacy) détaille les données collectées, leur hébergement et vos droits.",
          },
        ],
      },
    ],
  },
  troubleshooting: {
    title: "Dépannage",
    summary:
      "Les solutions aux problèmes les plus fréquents, des commandes absentes aux erreurs de permissions.",
    seoTitle: "Dépanner votre bot Discord — Documentation Disblock",
    seoDescription:
      "Corrigez les commandes slash invisibles, les événements muets, les erreurs Missing Permissions, les interactions échouées et les soucis de token.",
    sections: [
      {
        id: "commands",
        heading: "Commandes et interactions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "command-missing",
                question: "Ma commande slash n'apparaît pas dans Discord",
                answer: [
                  "Vérifiez que vous avez enregistré : les commandes sont envoyées à Discord à l'enregistrement. Rechargez ensuite Discord (`Ctrl/⌘ + R`), qui garde la liste des commandes en cache.",
                  "Si la commande est grisée ou absente pour certains membres, vérifiez son réglage **qui peut l'utiliser**. Si le bot a été invité sans la portée des commandes, réinvitez-le depuis **Paramètres → Serveurs**.",
                ],
              },
              {
                id: "interaction-failed",
                question: "Discord affiche « Échec de l'interaction »",
                answer: [
                  "Discord affiche ce message quand aucune réponse n'arrive en 3 secondes. Vérifiez que le bot tourne dans sa **Vue d'ensemble**, puis cherchez l'exécution dans **Activité** : une erreur y indique le bloc en cause.",
                  "Pour un bouton, un menu ou une modale, vérifiez que son ID correspond exactement à celui d'un déclencheur. Si vous avez défini une [Interactions Endpoint URL](discord-setup#http-interactions), vérifiez que c'est bien celle affichée dans Paramètres. Pour inspecter un ID ou un lien de message, le [décodeur de snowflake](tools/discord-snowflake-decoder) gratuit extrait chaque ID et affiche sa date de création.",
                ],
              },
              {
                id: "button-nothing",
                question: "Cliquer sur un bouton ne fait rien",
                answer: [
                  "Chaque bouton a besoin d'un déclencheur [[trigger:quand le bouton … est cliqué]] avec exactement le même ID. Les boutons lien ouvrent une URL et ne lancent jamais de déclencheur.",
                ],
              },
            ],
          },
        ],
      },
      {
        id: "events",
        heading: "Événements et permissions",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "events-never-fire",
                question: "Les déclencheurs d'arrivée de membre ou de message ne se lancent jamais",
                answer: [
                  "Ils exigent des intents privilégiés. Dans **Paramètres → Intents privilégiés**, toute ligne marquée **Requis par les déclencheurs** mais non activée doit être activée dans le Developer Portal. Voir [les étapes](discord-setup#privileged-intents).",
                ],
              },
              {
                id: "missing-permissions",
                question: "Missing Permissions (403) en publiant ou en modérant",
                answer: [
                  "Placez le rôle du bot au-dessus de chaque rôle qu'il donne, retire ou modère, dans **Paramètres du serveur → Rôles**. Vérifiez ensuite les permissions spécifiques du salon.",
                  "Si vous avez ajouté des blocs qui demandent de nouvelles permissions, réinvitez le bot depuis **Paramètres → Serveurs** : le nouveau lien les inclut.",
                ],
              },
            ],
          },
        ],
      },
      {
        id: "bot-account",
        heading: "Bot, token et offre",
        blocks: [
          {
            type: "qa",
            items: [
              {
                id: "bot-offline",
                question: "Le bot est hors ligne ou le token est refusé",
                answer: [
                  "Si le token a été réinitialisé dans le Developer Portal, ou par Discord après une fuite, collez le nouveau dans **Paramètres → Token du bot**. Blocs et variables sont conservés.",
                  "Si le bot affiche **Arrêté**, redémarrez-le depuis son en-tête.",
                ],
              },
              {
                id: "save-refused",
                question: "L'enregistrement est refusé à cause de l'offre Free",
                answer: [
                  "Les programmes avec un déclencheur d'événement, un déclencheur planifié, ou plus de variables sauvegardées que l'offre n'en garde exigent une [offre supérieure](plans-and-billing#upgrade). L'éditeur sélectionne le bloc concerné : retirez-le ou regroupez des variables, ou passez le bot à une offre supérieure.",
                ],
              },
              {
                id: "limit-reached",
                question: "Activité affiche « monthly DCU limit reached »",
                answer: [
                  "Le bot a utilisé ses DCU du mois (1 000 en Free) et soit votre compte n'a plus de [crédits](plans-and-billing#credits), soit le bot a dépensé son plafond mensuel de crédits : le message le précise alors. Il répond de nouveau le mois suivant, tout de suite si vous ajoutez des crédits ou relevez le plafond, ou une fois passé à une offre supérieure.",
                ],
              },
              {
                id: "lost-changes",
                question: "Mes modifications non enregistrées ont disparu",
                answer: [
                  "Les brouillons sont enregistrés sur Disblock au fil de vos modifications. Si vous étiez hors ligne, les dernières sont encore dans le navigateur utilisé : ouvrez-y l'éditeur, connecté, et elles seront envoyées. Sinon, cherchez dans **Historique** la dernière version enregistrée.",
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};
