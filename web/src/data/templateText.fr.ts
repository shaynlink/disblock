import type { TemplateTexts } from "./templateText.ts";

const STAFF_ROLE_HINT = "Le rôle du bot doit être placé au-dessus dans les paramètres du serveur.";

const MODERATOR_FIELDS = {
  modRoleId: {
    label: "ID du rôle modérateur",
    hint: "Vérifié à chaque commande de modération.",
  },
  logChannelId: {
    label: "ID du salon de logs",
    hint: "Reçoit un embed pour chaque avertissement, sourdine, expulsion et message supprimé.",
  },
};

export const TEMPLATE_TEXT_FR: TemplateTexts = {
  welcome: {
    name: "Bienvenue et au revoir",
    title: "Modèle de bot de bienvenue Discord",
    seoTitle: "Bot de bienvenue Discord : modèle à modifier | Disblock",
    seoDescription:
      "Un bot de bienvenue Discord à modifier en blocs : un embed par arrivée, un rôle de départ, un compteur et un message d'au revoir. Sans code.",
    summary:
      "Accueillez chaque membre avec un embed, donnez-lui un rôle de départ, comptez les arrivées et annoncez les départs.",
    highlights: [
      "Un embed de bienvenue et un embed d'au revoir dans le salon de votre choix",
      "Un rôle de départ donné dès l'arrivée",
      "Un compteur d'arrivées à afficher partout avec `{server:member_joins}`",
    ],
    how: [
      "Quelqu'un rejoint le serveur : le bot lui donne le rôle de départ.",
      "Le compteur `member_joins` augmente de un. C'est une variable de serveur sauvegardée : elle résiste aux redémarrages.",
      "Le bot publie un message de bienvenue avec un embed qui montre le numéro d'arrivée et l'identifiant du membre.",
      "Quand quelqu'un part, un second embed lui dit au revoir dans le même salon.",
    ],
    ideas: [
      "Traduisez les messages, écrits en anglais dans le modèle, et ajoutez un lien vers votre règlement.",
      "Envoyez aussi l'accueil en message privé.",
      "Mentionnez un rôle du staff toutes les cent arrivées, avec une condition sur le compteur.",
    ],
    faq: [
      {
        question: "Pourquoi un bot de bienvenue demande-t-il l'intent Server Members ?",
        answer:
          "Discord ne signale les arrivées et les départs qu'aux applications qui ont l'intent **Server Members**. Vous l'activez dans le portail développeur Discord, comme l'explique le [guide de configuration](discord-setup#privileged-intents).",
      },
      {
        question: "Peut-on accueillir les membres avec un bot gratuit ?",
        answer:
          "Oui, avec un bouton à la place de l'événement. Le modèle [Vérification par bouton](templates/verification-gate) affiche votre règlement et donne le rôle membre au clic, avec toutes les offres.",
      },
    ],
    fields: {
      channelId: {
        label: "ID du salon de bienvenue",
        hint: "Sert aux messages de bienvenue et d'au revoir.",
      },
      roleId: {
        label: "ID du rôle de départ",
        hint: "Donné automatiquement à chaque arrivée.",
      },
    },
  },
  verification_gate: {
    name: "Vérification par bouton",
    title: "Modèle de bot de vérification Discord",
    seoTitle: "Bot de vérification Discord gratuit : modèle | Disblock",
    seoDescription:
      "Un bot de vérification Discord gratuit : publiez le règlement, le membre clique sur « J'accepte » et reçoit son rôle. Sans code ni intent.",
    summary:
      "Publiez votre règlement avec `/verify-panel` : un clic sur le bouton donne le rôle membre, et chaque membre est compté.",
    highlights: [
      "Un embed de règlement avec un bouton d'acceptation",
      "Le rôle membre donné au clic, une seule fois",
      "Un compteur de membres vérifiés, `{server:verified_members}`",
    ],
    how: [
      "Vous lancez `/verify-panel`, réservée aux membres qui ont la permission Gérer le serveur.",
      "Le bot publie votre règlement dans un embed, avec un bouton vert.",
      "Un membre clique : le bot vérifie s'il a déjà le rôle, et le lui donne sinon.",
      "Il reçoit une réponse privée avec son numéro de membre vérifié.",
    ],
    ideas: [
      "Cachez vos salons à tous sauf au rôle membre : les nouveaux voient d'abord le règlement.",
      "Ouvrez un formulaire avec une question au lieu de donner le rôle tout de suite.",
      "Notez chaque vérification dans un salon du staff.",
    ],
    faq: [
      {
        question: "Pourquoi le bot n'arrive-t-il pas à donner le rôle ?",
        answer:
          "Discord interdit à un bot de donner un rôle placé au-dessus du sien. Dans **Paramètres du serveur → Rôles**, glissez le rôle du bot au-dessus du rôle membre, et vérifiez qu'il a la permission Gérer les rôles.",
      },
      {
        question: "La vérification par bouton arrête-t-elle les raids ?",
        answer:
          "Elle freine les comptes de spam simples, qui doivent cliquer avant d'écrire. Ce n'est pas un captcha : contre un raid ciblé, ajoutez le niveau de vérification de Discord et l'AutoMod.",
      },
    ],
    fields: {
      roleId: {
        label: "ID du rôle membre",
        hint: "Donné quand le membre accepte le règlement. Le rôle du bot doit être placé au-dessus.",
      },
      rules: { label: "Règlement", hint: "Affiché dans le panneau, au-dessus du bouton." },
    },
  },
  levels: {
    name: "Niveaux et XP",
    title: "Modèle de bot de niveaux Discord",
    seoTitle: "Bot de niveaux Discord : modèle XP et rang | Disblock",
    seoDescription:
      "Un bot de niveaux Discord à modifier en blocs : XP par réaction, commande /claim-xp, annonces de niveau et carte /rank. Sans code, hébergé 24/7.",
    summary:
      "Récompensez les réactions et `/claim-xp` avec de l'XP sauvegardée, annoncez les niveaux et affichez la carte `/rank`.",
    highlights: [
      "5 XP pour chaque réaction ajoutée par un membre",
      "15 à 30 XP de bonus avec `/claim-xp`",
      "Un niveau tous les 100 XP, annoncé dans votre salon",
    ],
    how: [
      "Un membre réagit à un message : il gagne 5 XP, sauvegardés pour lui.",
      "`/claim-xp` ajoute un montant tiré au hasard entre 15 et 30.",
      "À 100 XP, le bot retire 100 XP, ajoute un niveau et l'annonce dans votre salon.",
      "`/rank` montre le niveau et la progression du membre dans un embed.",
    ],
    ideas: [
      "Ajoutez un délai à `/claim-xp`, comme dans la version Free : ici, elle n'en a pas.",
      "Donnez un rôle aux niveaux 5, 10 et 20.",
      "Rendez chaque niveau plus long en comparant l'XP au niveau multiplié par 100.",
    ],
    faq: [
      {
        question: "Les membres gagnent-ils de l'XP avec leurs messages ?",
        answer:
          "Pas dans ce modèle, qui compte les réactions et une commande. Vous pouvez ajouter un déclencheur de message avec les mêmes blocs, et un délai pour que le spam ne rapporte rien. Le [guide des niveaux](blog/discord-levels-system) compare les choix.",
      },
      {
        question: "Existe-t-il un bot de niveaux gratuit ?",
        answer:
          "Oui. [Niveaux par commandes](templates/command-levels) garde les niveaux et la carte `/rank`, et remplace les réactions par une commande `/claim-xp` par heure. Il fonctionne avec l'offre Free.",
      },
    ],
    fields: {
      channelId: {
        label: "ID du salon des annonces de niveau",
        hint: "Reçoit un message chaque fois qu'un membre gagne un niveau.",
      },
    },
  },
  command_levels: {
    name: "Niveaux par commandes",
    title: "Modèle de bot de niveaux Discord gratuit",
    seoTitle: "Bot de niveaux Discord gratuit par commandes | Disblock",
    seoDescription:
      "Un bot de niveaux Discord gratuit : /claim-xp une fois par heure, un niveau tous les 100 XP et une carte /rank. Sans code ni intent privilégié.",
    summary:
      "Les membres gagnent 15 à 30 XP par heure avec `/claim-xp`, montent d'un niveau tous les 100 XP et consultent leur carte `/rank`.",
    highlights: [
      "Une commande `/claim-xp` par heure et par membre",
      "Un niveau tous les 100 XP",
      "Une carte `/rank` avec le niveau et la progression",
    ],
    how: [
      "Un membre lance `/claim-xp` : le bot tire entre 15 et 30 XP et les sauvegarde.",
      "S'il revient dans l'heure, une réponse privée lui dit quand recommencer.",
      "À 100 XP, le bot retire 100 XP, ajoute un niveau et le félicite.",
      "`/rank` montre son niveau et son XP dans un embed.",
    ],
    ideas: [
      "Passez le délai d'une heure à un jour pour un rythme plus lent.",
      "Donnez un rôle quand un membre atteint un niveau.",
      "Ajoutez un bonus pour les membres qui ont un rôle de soutien.",
    ],
    faq: [
      {
        question: "Pourquoi des commandes plutôt que de l'XP par message ?",
        answer:
          "Une commande atteint le bot sans connexion permanente à Discord : elle fonctionne avec l'offre Free, ne s'endort jamais et ne demande aucun intent privilégié. Et le spam ne rapporte rien.",
      },
      {
        question: "Les membres perdent-ils leur XP si je modifie le bot ?",
        answer:
          "Non. L'XP et les niveaux sont des variables de membre sauvegardées : elles restent quand vous changez les blocs, tant que vous gardez les noms `xp` et `level`.",
      },
    ],
    fields: {},
  },
  reaction_roles: {
    name: "Rôles par réaction",
    title: "Modèle de bot de rôles par réaction Discord",
    seoTitle: "Bot de rôles par réaction Discord : modèle | Disblock",
    seoDescription:
      "Un bot de rôles par réaction Discord à modifier en blocs : un panneau, un rôle donné quand un membre réagit et retiré avec sa réaction. Sans code.",
    summary:
      "Publiez un panneau avec `/roles-panel`, donnez un rôle à ceux qui réagissent et retirez-le avec la réaction.",
    highlights: [
      "Une commande `/roles-panel` qui publie l'embed",
      "Le rôle donné quand la réaction est ajoutée",
      "Le rôle retiré quand la réaction est enlevée",
    ],
    how: [
      "Vous lancez `/roles-panel`, réservée aux membres qui ont la permission Gérer les rôles, et le bot publie l'embed.",
      "Copiez l'identifiant de ce message dans le champ **ID du message du panneau** : seules ses réactions compteront.",
      "Un membre réagit avec votre emoji : le bot lui donne le rôle.",
      "Il enlève sa réaction : le bot retire le rôle.",
    ],
    ideas: [
      "Dupliquez les deux déclencheurs de réaction pour chaque autre emoji et rôle.",
      "Envoyez un message privé qui confirme le changement.",
    ],
    faq: [
      {
        question: "Rôles par réaction ou menu de rôles ?",
        answer:
          "Un menu confirme chaque choix en privé, contient jusqu'à 25 options et fonctionne avec un bot Free. Les réactions se voient mieux, mais demandent Starter. Le [comparatif](blog/reaction-roles-vs-select-menu-roles) détaille les deux.",
      },
      {
        question: "Peut-on utiliser un emoji personnalisé ?",
        answer:
          "Oui. Écrivez-le sous la forme `nom:id` dans la configuration. Pour trouver l'identifiant, tapez l'emoji dans Discord avec une barre oblique inversée devant.",
      },
    ],
    fields: {
      roleId: { label: "ID du rôle à donner", hint: STAFF_ROLE_HINT },
      emoji: {
        label: "Emoji de réaction",
        hint: "Un emoji standard (comme 🔔) ou personnalisé, écrit nom:id.",
      },
      messageId: {
        label: "ID du message du panneau (facultatif)",
        hint: "Collez l'identifiant du message après avoir lancé `/roles-panel`, pour n'écouter que lui.",
      },
    },
  },
  role_menu: {
    name: "Menu de rôles",
    title: "Modèle de bot de menu de rôles Discord",
    seoTitle: "Bot de rôles Discord gratuit avec menu | Disblock",
    seoDescription:
      "Un bot de rôles Discord gratuit : un menu déroulant où chaque membre choisit un rôle pour l'obtenir, et le rechoisit pour l'enlever. Sans code.",
    summary:
      "Publiez un `/roles-panel` avec un menu de trois rôles : choisir un rôle le donne, le choisir à nouveau l'enlève.",
    highlights: [
      "Une commande `/roles-panel` qui publie le menu",
      "Un choix pour ajouter, le même pour enlever",
      "Une confirmation privée à chaque changement",
    ],
    how: [
      "Vous lancez `/roles-panel`, réservée aux membres qui ont la permission Gérer les rôles.",
      "Le bot publie un embed avec un menu de trois rôles, aux noms que vous avez choisis.",
      "Un membre choisit un rôle : le bot regarde s'il l'a déjà, puis le donne ou l'enlève.",
      "Une réponse privée confirme le changement : le salon reste propre.",
    ],
    ideas: [
      "Ajoutez des options : un menu Discord en contient jusqu'à 25.",
      "Laissez choisir plusieurs rôles à la fois en augmentant le maximum du menu.",
      "Faites un menu pour les notifications et un autre pour les régions ou les jeux.",
    ],
    faq: [
      {
        question: "Faut-il un bot payant pour les rôles en libre-service ?",
        answer:
          "Non. Un menu est une interaction, comme une commande slash : il fonctionne avec l'offre Free, sans intent privilégié. Seuls les [rôles par réaction](templates/reaction-roles) demandent Starter.",
      },
      {
        question: "De quelle permission le bot a-t-il besoin ?",
        answer:
          "Gérer les rôles, et un rôle à lui placé au-dessus de ceux qu'il donne dans **Paramètres du serveur → Rôles**.",
      },
    ],
    fields: Object.fromEntries(
      [1, 2, 3].flatMap((n) => [
        [`role${n}`, { label: `ID du rôle ${n}`, hint: STAFF_ROLE_HINT }],
        [
          `role${n}Label`,
          { label: `Nom du rôle ${n} dans le menu`, hint: "Ce que les membres voient." },
        ],
      ]),
    ),
  },
  moderation: {
    name: "Modération",
    title: "Modèle de bot de modération Discord",
    seoTitle: "Bot de modération Discord avec filtre : modèle | Disblock",
    seoDescription:
      "Un bot de modération Discord à modifier en blocs : /warn, /mute et /kick pour vos modérateurs, un salon de logs et un filtre de mot interdit.",
    summary:
      "`/warn`, `/mute` et `/kick` pour vos modérateurs, un journal de chaque action et un filtre qui supprime un mot interdit.",
    highlights: [
      "`/warn`, `/mute` (10 minutes) et `/kick`, chacune avec un motif",
      "Des avertissements comptés : une heure de sourdine au troisième, `/warnings` pour les lire, `/unwarn` pour en effacer un",
      "Un embed dans votre salon de logs pour chaque action",
      "Les messages contenant le mot interdit supprimés, et leur auteur prévenu",
    ],
    how: [
      "Un modérateur lance une commande avec un membre et un motif. Le bot vérifie qu'il a le rôle modérateur.",
      "Il enregistre l'avertissement et prévient le membre en privé, le met en sourdine 10 minutes ou l'expulse. À partir du troisième avertissement, il le met aussi en sourdine une heure.",
      "Il publie le membre, le modérateur et le motif dans le salon de logs.",
      "Quand un message contient le mot interdit, le bot le supprime, prévient l'auteur en privé et le note. Les modérateurs en sont exemptés.",
    ],
    ideas: [
      "Changez le nombre d'avertissements qui mène à une sourdine, ou expulsez au cinquième.",
      "Copiez le filtre pour d'autres mots ou liens.",
      "Ajoutez la durée de la sourdine en option de `/mute`.",
    ],
    faq: [
      {
        question: "Pourquoi le filtre demande-t-il l'intent Message Content ?",
        answer:
          "Sans lui, Discord envoie au bot les messages sans leur texte. Activez **Message Content** dans le portail développeur Discord. Les commandes, elles, s'en passent.",
      },
      {
        question: "Peut-on modérer avec un bot gratuit ?",
        answer:
          "Oui. [Commandes de modération](templates/moderation-commands) offre les mêmes commandes, avertissements et journal, sans le filtre.",
      },
    ],
    fields: {
      ...MODERATOR_FIELDS,
      blockedWord: {
        label: "Mot interdit",
        hint: "Les messages qui contiennent ce mot sont supprimés automatiquement.",
      },
    },
  },
  moderation_commands: {
    name: "Commandes de modération",
    title: "Modèle de bot de modération Discord gratuit",
    seoTitle: "Bot de modération Discord gratuit : warn, mute | Disblock",
    seoDescription:
      "Un bot de modération Discord gratuit : /warn, /mute et /kick, vérification du rôle modérateur et journal des actions. Sans code ni intent.",
    summary:
      "`/warn`, `/mute` et `/kick` pour les membres qui ont votre rôle modérateur, avec un journal de chaque action.",
    highlights: [
      "`/warn`, `/mute` (10 minutes) et `/kick`, chacune avec un motif",
      "Des avertissements comptés : une heure de sourdine au troisième, `/warnings` pour les lire, `/unwarn` pour en effacer un",
      "Un embed dans votre salon de logs pour chaque action",
      "Commandes refusées à ceux qui n'ont pas le rôle modérateur",
    ],
    how: [
      "Un modérateur lance `/warn`, `/mute` ou `/kick` avec un membre et un motif.",
      "Le bot vérifie le rôle modérateur, et refuse en privé s'il manque.",
      "Il enregistre l'avertissement et prévient le membre en privé, le met en sourdine 10 minutes ou l'expulse. À partir du troisième avertissement, il le met aussi en sourdine une heure.",
      "Il publie le membre, le modérateur et le motif dans le salon de logs.",
    ],
    ideas: [
      "Ajoutez une commande `/ban` en copiant `/kick`.",
      "Réglez la permission de chaque commande pour ne la montrer qu'aux modérateurs.",
      "Changez le nombre d'avertissements qui mène à une sourdine, ou expulsez au cinquième.",
    ],
    faq: [
      {
        question: "Pourquoi le bot n'arrive-t-il pas à expulser quelqu'un ?",
        answer:
          "Il lui faut les permissions Expulser des membres et Exclure temporairement des membres, et un rôle placé au-dessus du plus haut rôle du membre. Aucun bot ne peut agir sur le propriétaire du serveur.",
      },
      {
        question: "Peut-il supprimer des messages tout seul ?",
        answer:
          "Pas celui-ci : lire les messages demande un événement, inclus dans Starter. Voyez le modèle [Modération](templates/moderation) complet, ou l'AutoMod de Discord.",
      },
    ],
    fields: MODERATOR_FIELDS,
  },
  tickets: {
    name: "Tickets de support",
    title: "Modèle de bot de tickets Discord",
    seoTitle: "Bot de tickets Discord gratuit : modèle | Disblock",
    seoDescription:
      "Un bot de tickets Discord gratuit : le membre choisit un sujet dans un menu, le staff reçoit une carte numérotée à prendre en charge et à fermer.",
    summary:
      "Le membre choisit un sujet dans un menu, et votre staff reçoit une carte de ticket numérotée à prendre en charge et à fermer.",
    highlights: [
      "Un `/ticket-panel` avec un menu de trois sujets",
      "Des cartes numérotées dans votre salon du staff, `{server:ticket_count}`",
      "Des boutons de prise en charge et de fermeture réservés au staff",
    ],
    how: [
      "Un membre du staff lance `/ticket-panel` et le bot publie le menu.",
      "Un membre choisit l'un des trois sujets : aide générale, compte et rôles, ou signalement.",
      "Le bot ajoute un au compteur et publie une carte dans le salon du staff, avec le sujet et le membre.",
      "Le staff prend le ticket en charge, puis le ferme : la carte montre qui s'en occupe. Les autres membres sont refusés.",
    ],
    ideas: [
      "Traduisez et renommez les sujets, écrits en anglais dans le modèle.",
      "Ouvrez un formulaire pour recueillir les détails avant de publier la carte.",
      "Prévenez le membre en privé quand son ticket est fermé.",
    ],
    faq: [
      {
        question: "Où se passe la conversation ?",
        answer:
          "Ce modèle est une file d'attente : le staff voit la demande et contacte le membre. Pour un salon par ticket, prenez [Tickets avec salon](templates/dynamic-tickets). Le [guide des tickets](blog/discord-ticket-bot-setup) compare les deux.",
      },
      {
        question: "Combien de tickets un bot gratuit peut-il traiter ?",
        answer:
          "Chaque commande, choix de menu et clic compte pour une exécution, et un bot Free en a 1 000 par mois. Un ticket ouvert, pris en charge et fermé en utilise trois.",
      },
    ],
    fields: {
      staffChannelId: {
        label: "ID du salon du staff",
        hint: "Reçoit les cartes de ticket, avec leurs boutons.",
      },
      staffRoleId: {
        label: "ID du rôle du staff",
        hint: "Vérifié pour prendre en charge, fermer et publier `/ticket-panel`.",
      },
    },
  },
  dynamic_tickets: {
    name: "Tickets avec salon",
    title: "Modèle de bot de tickets Discord avec salons",
    seoTitle: "Bot de tickets Discord : un salon par ticket | Disblock",
    seoDescription:
      "Un bot de tickets Discord gratuit : /ticket crée un salon pour le membre et votre staff, un bouton le supprime quand la demande est réglée.",
    summary:
      "`/ticket` crée un salon pour le membre et votre staff, et un bouton le supprime quand la demande est réglée.",
    highlights: [
      "Une commande `/ticket` ouverte à tous les membres",
      "Un salon `ticket-nom` dans la catégorie de votre choix",
      "Un bouton pour fermer le ticket et supprimer son salon",
    ],
    how: [
      "Un membre lance `/ticket` : le bot crée un salon à son nom.",
      "Il cache le salon à `@everyone`, puis permet au membre et au rôle du staff de le voir et d'y écrire.",
      "Il y publie un embed qui invite le membre à décrire son problème, avec un bouton de fermeture.",
      "Un clic sur ce bouton supprime le salon, et ses messages avec lui.",
    ],
    ideas: [
      "Réservez la fermeture au staff, en vérifiant le rôle avant la suppression.",
      "Demandez d'abord un sujet dans un formulaire.",
      "Limitez chaque membre à un ticket par heure avec un délai.",
    ],
    faq: [
      {
        question: "Les salons de tickets sont-ils privés ?",
        answer:
          "Oui. Le bot cache chaque salon à `@everyone` : le membre, le rôle du staff, le bot et les administrateurs du serveur le voient. Les rôles autorisés par la catégorie choisie le voient aussi.",
      },
      {
        question: "La conversation est-elle gardée à la fermeture ?",
        answer:
          "Non, le salon est supprimé. Pour en garder une trace, publiez un résumé dans un salon de logs avant la suppression, ou verrouillez le salon au lieu de le supprimer.",
      },
    ],
    fields: {
      categoryId: {
        label: "ID de la catégorie des tickets (facultatif)",
        hint: "Les nouveaux salons y sont créés.",
      },
      staffRoleId: {
        label: "ID du rôle du staff",
        hint: "Peut voir les salons de tickets et y répondre.",
      },
      botRoleId: {
        label: "ID du rôle du bot",
        hint: "Un rôle que possède votre bot. Les salons de tickets sont cachés à tous les autres : il en a besoin pour y écrire et les fermer.",
      },
    },
  },
  disblock_faq: {
    name: "FAQ en commandes",
    title: "Modèle de bot FAQ pour Discord",
    seoTitle: "Bot FAQ Discord : modèle de commandes d'aide | Disblock",
    seoDescription:
      "Un bot FAQ Discord gratuit : /help, /docs, /status et /report répondent en privé. Mettez vos liens et vos textes à la place. Sans code.",
    summary:
      "Quatre commandes, `/help`, `/docs`, `/status` et `/report`, qui envoient les membres vers la bonne page d'aide, en privé.",
    highlights: [
      "Quatre commandes slash aux réponses privées",
      "Des liens en anglais et en français, réglés dans un formulaire",
      "Aucun intent privilégié ni connexion permanente",
    ],
    how: [
      "Un membre lance `/help` et reçoit vos liens principaux.",
      "`/docs` ouvre la documentation en deux langues.",
      "`/status` renvoie vers votre page d'état.",
      "`/report` indique le salon des bugs, et ce qu'il faut y écrire.",
    ],
    ideas: [
      "C'est le bot de la communauté Disblock : réécrivez les réponses pour votre projet.",
      "Ajoutez une commande pour chaque question qui revient toutes les semaines.",
      "Ajoutez des boutons de lien sous les réponses.",
    ],
    faq: [
      {
        question: "Peut-on s'en servir pour autre chose que Disblock ?",
        answer:
          "Oui. Les liens sont des champs de configuration, et chaque réponse est le texte d'un bloc. Remplacez les deux : il devient le bot d'aide de votre jeu, boutique ou projet.",
      },
      {
        question: "Pourquoi les réponses sont-elles privées ?",
        answer:
          "Seul le membre qui demande les voit : la même question posée dix fois ne remplit pas le salon. Désactivez l'option privée du bloc de réponse pour répondre en public.",
      },
    ],
    fields: {
      docsUrl: {
        label: "Lien de la documentation en anglais",
        hint: "Le guide en anglais utilisé par `/docs` et `/help`.",
      },
      docsUrlFr: {
        label: "Lien de la documentation en français",
        hint: "Le guide en français utilisé par `/docs` et `/help`.",
      },
      statusUrl: {
        label: "Lien de la page d'état",
        hint: "La page publique utilisée par `/status`.",
      },
      reportChannelId: {
        label: "ID du salon des bugs",
        hint: "`/report` y envoie les membres. Ils doivent pouvoir le voir.",
      },
    },
  },
  automod_shield: {
    name: "AutoMod et vocal",
    title: "Modèle de bot AutoMod pour Discord",
    seoTitle: "Bot AutoMod Discord avec exclusion vocale | Disblock",
    seoDescription:
      "Un bot Discord qui crée une règle AutoMod par mots-clés, signale chaque message bloqué à votre staff et déconnecte un membre du vocal. Sans code.",
    summary:
      "Créez une règle AutoMod Discord pour les mots à bloquer, soyez alerté à chaque blocage et déconnectez un membre du vocal.",
    highlights: [
      "Une commande `/setup-automod` qui crée la règle",
      "Une alerte avec le membre et le mot-clé à chaque blocage",
      "Une commande `/vckick` qui déconnecte un membre du vocal",
    ],
    how: [
      "Vous listez les mots à bloquer, puis lancez `/setup-automod` une fois : le bot crée une règle nommée « Filtre anti-arnaque ».",
      "Discord bloque lui-même les messages concernés avant leur affichage.",
      "Chaque fois, le bot signale le membre et le mot-clé dans votre salon d'alertes.",
      "`/vckick` déconnecte de son salon vocal le membre choisi.",
    ],
    ideas: [
      "Mettez en sourdine un membre dont trois messages ont été bloqués.",
      "Mentionnez vos modérateurs dans l'alerte.",
      "Ajoutez une seconde règle pour les liens d'invitation.",
    ],
    faq: [
      {
        question: "Qui peut lancer /setup-automod et /vckick ?",
        answer:
          "Les membres qui ont la permission Gérer le serveur pour la première, et Exclure temporairement des membres pour la seconde. Vous pouvez en choisir une autre dans le bloc déclencheur de chaque commande.",
      },
      {
        question: "AutoMod ou un bot qui supprime les messages ?",
        answer:
          "L'AutoMod bloque un message avant que quiconque le lise, et le bot n'a pas besoin de l'intent Message Content. Un bot qui lit les messages peut en faire plus, comme compter les avertissements : voyez [Modération](templates/moderation).",
      },
    ],
    fields: {
      blockedWords: {
        label: "Mots-clés bloqués (séparés par des virgules)",
        hint: "Servent à créer la règle AutoMod de Discord.",
      },
      alertChannelId: {
        label: "ID du salon d'alertes",
        hint: "Reçoit une alerte chaque fois que la règle agit.",
      },
    },
  },
  event_invites: {
    name: "Événements et invitations",
    title: "Modèle de bot d'événements Discord",
    seoTitle: "Bot d'événements Discord avec invitations | Disblock",
    seoDescription:
      "Un bot d'événements Discord : une commande programme l'événement, crée une invitation de 24 heures et annonce les deux. Sans code, en blocs.",
    summary:
      "Une commande programme un événement, crée une invitation et annonce les deux. Les invitations supprimées sont notées.",
    highlights: [
      "Une commande `/announce-event` avec le titre de l'événement",
      "Un lien d'invitation valable 24 heures, publié avec l'annonce",
      "Une ligne de journal pour chaque invitation supprimée",
    ],
    how: [
      "Vous lancez `/announce-event` avec un titre.",
      "Le bot programme un événement sur le serveur, une heure plus tard et pour 90 minutes.",
      "Il crée une invitation vers le salon choisi, valable 24 heures.",
      "Il annonce l'événement et le lien dans votre salon. Si une invitation est supprimée ensuite, il l'y signale.",
    ],
    ideas: [
      "Ajoutez des options pour l'heure de début et la durée.",
      "Mentionnez un rôle événements dans l'annonce.",
      "Remplacez le lieu, « Conférence Discord », par le vôtre.",
    ],
    faq: [
      {
        question: "De quelles permissions le bot a-t-il besoin ?",
        answer:
          "Gérer les événements pour programmer, Créer une invitation pour le lien, et Gérer les salons, sans laquelle Discord ne signale pas les invitations supprimées.",
      },
      {
        question: "Qui peut annoncer un événement ?",
        answer:
          "Les membres qui ont la permission Gérer le serveur. Vous pouvez en choisir une autre dans le bloc déclencheur de `/announce-event`.",
      },
    ],
    fields: {
      inviteChannelId: {
        label: "ID du salon de l'invitation",
        hint: "Le salon où mènent les invitations créées.",
      },
      logChannelId: {
        label: "ID du salon des annonces",
        hint: "Reçoit les annonces et les suppressions d'invitations.",
      },
    },
  },
  webhook_audit_relay: {
    name: "Relais du journal d'audit",
    title: "Modèle de bot de logs d'audit Discord",
    seoTitle: "Bot de logs Discord : journal d'audit par webhook | Disblock",
    seoDescription:
      "Un bot de logs Discord : chaque entrée du journal d'audit publiée dans un salon par webhook, et une alerte quand un webhook change. Sans code.",
    summary:
      "Publiez chaque entrée du journal d'audit dans un salon, par webhook, et soyez prévenu quand les webhooks changent.",
    highlights: [
      "Chaque entrée du journal en embed, avec son action, son auteur et son motif",
      "Un webhook créé par `/setup-audit-webhook`, avec son propre nom",
      "Une alerte quand les webhooks d'un salon changent",
    ],
    how: [
      "Vous lancez `/setup-audit-webhook` : le bot crée un webhook dans votre salon de logs et vous donne son identifiant.",
      "Vous collez cet identifiant dans le champ **ID du webhook** et enregistrez.",
      "Dès lors, chaque entrée du journal est publiée : qui a fait quoi, à qui et pourquoi.",
      "Si quelqu'un modifie les webhooks d'un salon, le bot signale ce salon.",
    ],
    ideas: [
      "Ne publiez que les bannissements, expulsions et changements de rôle, avec une condition sur l'action.",
      "Envoyez les entrées graves dans un second salon.",
      "Mentionnez un administrateur quand les webhooks changent.",
    ],
    faq: [
      {
        question: "Pourquoi publier le journal d'audit dans un salon ?",
        answer:
          "Discord garde son journal d'audit 45 jours et ne le montre que dans les paramètres du serveur. Un salon en garde une copie consultable, et votre staff voit chaque entrée quand elle arrive.",
      },
      {
        question: "De quelles permissions le bot a-t-il besoin ?",
        answer:
          "Voir les logs du serveur pour recevoir les entrées, et Gérer les webhooks pour créer le relais. Seuls les membres qui ont la permission Gérer le serveur peuvent lancer `/setup-audit-webhook`.",
      },
    ],
    fields: {
      logChannelId: {
        label: "Salon des logs d'audit",
        hint: "Le webhook y est créé et les alertes y sont envoyées.",
      },
      webhookId: {
        label: "ID du webhook",
        hint: "Le webhook qui publie les entrées du journal.",
      },
    },
  },
  stage_host_manager: {
    name: "Animateur de conférence",
    title: "Modèle de bot de conférence Discord (Stage)",
    seoTitle: "Bot de conférence Discord (Stage) : modèle | Disblock",
    seoDescription:
      "Un bot pour les salons de conférence Discord : /stage-start ouvre la scène, ralentit le chat et l'annonce ; /stage-end la ferme. Sans code.",
    summary:
      "Ouvrez et fermez une conférence avec une commande, ralentissez son salon textuel pendant le direct et annoncez-la.",
    highlights: [
      "`/stage-start` ouvre la conférence avec un sujet",
      "`/stage-end` la ferme et enlève le mode lent",
      "Une annonce à chaque début de conférence",
    ],
    how: [
      "Vous lancez `/stage-start` avec un sujet : le bot ouvre la conférence.",
      "Il écrit le sujet sur le salon textuel associé et y règle un mode lent de 5 secondes.",
      "Quand la conférence commence, il y publie une annonce, même si quelqu'un l'a ouverte à la main.",
      "`/stage-end` ferme la conférence, remet le sujet du salon et enlève le mode lent.",
    ],
    ideas: [
      "Mentionnez un rôle événements dans l'annonce.",
      "Adaptez le mode lent à la taille de votre public.",
      "Publiez un résumé ou un lien vers l'enregistrement à la fin.",
    ],
    faq: [
      {
        question: "De quelles permissions le bot a-t-il besoin ?",
        answer:
          "Il doit être modérateur du salon de conférence : Gérer les salons, Rendre les membres muets et Déplacer des membres. Gérer les salons couvre aussi le mode lent et le sujet.",
      },
      {
        question: "Qui peut ouvrir une conférence avec le bot ?",
        answer:
          "Les membres qui ont la permission Gérer les salons. Vous pouvez en choisir une autre dans les blocs déclencheurs de `/stage-start` et `/stage-end`.",
      },
    ],
    fields: {
      stageChannelId: {
        label: "Salon de conférence",
        hint: "Le salon où les conférences s'ouvrent et se ferment.",
      },
      announceChannelId: {
        label: "Salon textuel associé",
        hint: "Reçoit les annonces ; son sujet et son mode lent suivent la conférence.",
      },
    },
  },
  smart_drop_formatter: {
    name: "Drops et mise en forme",
    title: "Modèle de bot de drops Discord",
    seoTitle: "Bot de drops Discord avec compte à rebours | Disblock",
    seoDescription:
      "Un bot Discord gratuit qui annonce un lot avec une rareté tirée au hasard et un compte à rebours, plus une commande /shout. Sans code.",
    summary:
      "Annoncez un lot avec une rareté tirée au hasard et un compte à rebours, et mettez un message en forme avec `/shout`.",
    highlights: [
      "Une commande `/drop` avec une rareté tirée parmi quatre",
      "Un compte à rebours que chacun voit dans son fuseau horaire",
      "Une commande `/shout` qui ajoute des applaudissements et compte les caractères",
    ],
    how: [
      "Vous lancez `/drop`, réservée aux membres qui ont la permission Gérer le serveur, avec un lot : le bot nettoie le texte et le met en majuscules.",
      "Il tire une rareté : Légendaire, Épique, Rare ou Commun.",
      "Il publie le drop dans votre salon, avec un compte à rebours de 5 minutes.",
      "`/shout` met un applaudissement entre les mots d'un message, et le signale s'il commence par « urgent ».",
    ],
    ideas: [
      "Ajoutez un bouton pour participer, et sauvegardez qui a cliqué.",
      "Rendez Légendaire plus rare en écrivant plusieurs fois les autres raretés dans la liste.",
    ],
    faq: [
      {
        question: "Le bot désigne-t-il un gagnant ?",
        answer:
          "Non. Le modèle annonce le drop et sa fin ; vous choisissez le gagnant, ou ajoutez un bouton de participation et un tirage au sort.",
      },
      {
        question: "Comment fonctionne le compte à rebours ?",
        answer:
          "C'est un timestamp Discord, que Discord met à jour lui-même. Vous pouvez en créer d'autres avec le [générateur de timestamps](tools/discord-timestamp-generator).",
      },
    ],
    fields: {
      announceChannelId: {
        label: "Salon des drops",
        hint: "Le salon où les drops sont publiés.",
      },
    },
  },
  logic_flow_toolkit: {
    name: "Boucles, listes et rangs",
    title: "Modèle de logique pour bot Discord : boucles et listes",
    seoTitle: "Boucles, listes et rangs pour bot Discord | Disblock",
    seoDescription:
      "Apprenez les boucles, les listes et les conditions sur un vrai bot Discord : une commande /checklist et un /rank à trois paliers, en blocs.",
    summary:
      "Deux petites commandes pour apprendre : une liste de tâches faite avec des boucles, et un rang à trois paliers.",
    highlights: [
      "`/checklist` transforme une liste à virgules en liste à puces",
      "`/rank` ajoute des points et donne Bronze, Argent ou Or",
      "Tous les blocs de logique à l'œuvre : boucles, listes, sinon si, valeurs par défaut",
    ],
    how: [
      "`/checklist` coupe votre texte aux virgules et construit une puce par élément. Sans texte, elle utilise un exemple.",
      "Une seconde boucle montre comment sauter un tour et s'arrêter avant la fin.",
      "`/rank` crée les points du membre à la première utilisation, puis en ajoute 10, ou le bonus indiqué.",
      "Des conditions choisissent le rang : Argent à partir de 25 points, Or à partir de 100.",
    ],
    ideas: [
      "Ouvrez-le dans le simulateur et changez les options pour voir chaque branche.",
      "Réutilisez la boucle pour annoncer une liste de gagnants.",
      "Donnez un rôle avec chaque rang.",
    ],
    faq: [
      {
        question: "Faut-il savoir coder ?",
        answer:
          "Non. Les blocs se lisent comme des phrases : « pour chaque élément », « si », « sinon si ». Le [guide de la logique et des variables](logic-and-variables) explique chacun.",
      },
      {
        question: "Que se passe-t-il si une boucle ne finit jamais ?",
        answer:
          "Elle ne peut pas tourner sans fin : Disblock limite le travail d'une exécution et l'arrête, puis signale le bloc dans l'activité du bot.",
      },
    ],
    fields: {},
  },
  daily_bag_quest: {
    name: "Butin quotidien et inventaire",
    title: "Modèle de bot économie Discord : butin quotidien",
    seoTitle: "Bot économie Discord : butin et inventaire | Disblock",
    seoDescription:
      "Un bot économie Discord gratuit : /daily donne un objet au hasard, gardé dans un inventaire sauvegardé, et /use le dépense. Sans code ni intent.",
    summary:
      "Les membres reçoivent un objet au hasard avec `/daily`, le gardent dans un sac sauvegardé et le dépensent avec `/use`.",
    highlights: [
      "Une commande `/daily` avec un délai pour chaque membre",
      "Un inventaire sauvegardé, sans doublon",
      "Une commande `/use` qui vérifie le sac et en retire l'objet",
    ],
    how: [
      "Un membre lance `/daily` : le bot tire Rubis, Boussole, Bouclier ou Lanterne.",
      "Il ajoute l'objet au sac, une liste sauvegardée pour chaque membre, et en montre le contenu.",
      "S'il revient trop tôt, une réponse privée donne le temps restant.",
      "`/use` retire un objet du sac, ou dit qu'il n'y est pas.",
    ],
    ideas: [
      "Réglez le délai à 86 400 secondes pour une vraie journée : il est de 60 secondes ici, pour tester facilement.",
      "Donnez un effet à chaque objet, comme un rôle ou de l'XP.",
      "Ajoutez des pièces et une commande `/shop`.",
    ],
    faq: [
      {
        question: "Les inventaires sont-ils gardés si le bot redémarre ?",
        answer:
          "Oui. Le sac est une variable de membre sauvegardée par Disblock. Il reste aussi quand vous modifiez les blocs.",
      },
      {
        question: "Un membre peut-il avoir deux fois le même objet ?",
        answer:
          "Pas par défaut : le bloc de liste ignore les doublons. Désactivez son option « sans doublon » pour que les objets s'accumulent.",
      },
    ],
    fields: {},
  },
  temporary_voice: {
    name: "Vocaux temporaires",
    title: "Modèle de bot de vocaux temporaires",
    seoTitle: "Bot de salons vocaux temporaires Discord : modèle | Disblock",
    seoDescription:
      "Un bot Discord où chaque membre rejoint un salon vocal pour obtenir le sien, supprimé dès qu'il est vide. À modifier en blocs, sans code.",
    summary:
      "Les membres rejoignent un salon vocal pour obtenir le leur. Le bot le crée, les y déplace et le supprime quand il est vide.",
    highlights: [
      "Un salon vocal au nom du membre qui le demande",
      "Supprimé dès que la dernière personne en sort",
      "Aucun salon oublié quand le bot redémarre",
    ],
    how: [
      "Un membre rejoint le salon vocal que vous avez choisi.",
      "Le bot crée un salon vocal à son nom et l'y déplace.",
      "Il écrit un message dans le chat de ce salon. Toute personne qui le voit peut le rejoindre.",
      "Quand la dernière personne en sort, le bot supprime le salon. S'il était hors ligne à ce moment-là, il le fait dans la minute qui suit son retour.",
    ],
    ideas: [
      "Limitez le nombre de membres, par exemple à 2 pour un duo.",
      "Ajoutez un second déclencheur avec un autre salon à rejoindre, pour une autre catégorie ou une autre limite.",
      "Cachez le salon à tous sauf au membre avec le bloc de permissions de salon.",
    ],
    faq: [
      {
        question: "De quelles permissions le bot a-t-il besoin ?",
        answer:
          "Gérer les salons pour créer et supprimer les salons, Se connecter et Déplacer des membres pour déplacer le membre, et Envoyer des messages pour le message dans le chat.",
      },
      {
        question: "Combien de salons temporaires un serveur peut-il avoir ?",
        answer:
          "50 en même temps pour chaque bot. Au-delà, le membre reste dans le salon qu'il a rejoint et l'exécution échoue avec une explication dans l'activité.",
      },
      {
        question: "Que deviennent les salons si j'éteins le bot ?",
        answer:
          "Ils restent tant qu'il est éteint, car rien ne peut les supprimer. Quand vous le rallumez, il supprime ceux qui sont vides. Si vous supprimez le bot, retirez les salons restants à la main.",
      },
    ],
    fields: {
      lobbyChannelId: {
        label: "Salon vocal à rejoindre",
        hint: "Les membres qui le rejoignent obtiennent un salon vocal à eux.",
      },
      categoryId: {
        label: "Catégorie des nouveaux salons (facultatif)",
        hint: "Les salons vocaux sont créés dans cette catégorie si elle est choisie.",
      },
    },
  },
};
