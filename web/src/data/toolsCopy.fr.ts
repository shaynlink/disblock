/** The free Discord tools in French: a chunk of its own, loaded by the French tool pages only. */
import type { ToolsCopy } from "./toolsData.ts";

export const TOOLS_FR: ToolsCopy = {
  index: {
    seo: {
      title: "Outils Discord gratuits — Embeds, permissions, timestamps | Disblock",
      description:
        "Outils Discord gratuits dans votre navigateur : créateur d'embeds avec aperçu, calculateur de permissions et lien d'invitation, générateur de timestamps, aperçu de mise en forme.",
    },
    hero: {
      eyebrow: "Outils Discord gratuits",
      title: "De petits outils pour Discord, gratuits et dans votre navigateur",
      subtitle:
        "Créez un embed, calculez les permissions d'un bot, écrivez une date que chacun lit dans son propre fuseau horaire, vérifiez le rendu d'un message. Sans connexion, rien n'est envoyé nulle part.",
    },
    open: (name) => `Ouvrir l'outil ${name}`,
  },
  common: {
    breadcrumb: "Outils",
    browserOnly:
      "Fonctionne entièrement dans votre navigateur : rien de ce que vous saisissez n'est envoyé à Disblock ni à Discord.",
    toolLabel: (name) => name,
    faqHeading: "Questions",
    relatedHeading: "Aller plus loin",
    relatedDocs: "Documentation",
    relatedTemplates: "Templates qui s'en servent",
    allTools: "Tous les outils",
    docTitles: {
      "getting-started": "Créer et héberger votre premier bot",
      "block-editor": "Découvrir l'éditeur de blocs",
      triggers: "Déclencheurs : commandes, composants et événements",
      "logic-and-variables": "Logique et variables sauvegardées",
      "messages-and-placeholders": "Messages, embeds et placeholders",
      "testing-and-activity": "Tester, simuler et suivre l'activité",
      "discord-setup": "Intents, permissions et interactions HTTP",
      "plans-and-billing": "Offres, limites et facturation",
      "security-and-data": "Sécurité et données personnelles",
      troubleshooting: "Dépannage",
    },
    copy: "Copier",
    copied: "Copié",
    cta: {
      title: "Faites-en un bot avec Disblock",
      subtitle:
        "Disblock transforme ce que vous créez ici en bot Discord que vous construisez en blocs et que nous hébergeons pour vous. Les bots Free fonctionnent par interactions et ne s'endorment jamais.",
      button: "Commencer gratuitement avec Discord",
      templates: "Voir les templates",
    },
  },
  tools: {
    "discord-embed-builder": {
      name: "Créateur d'embeds",
      summary:
        "Composez un embed Discord avec un aperçu en direct, exportez-le en JSON ou envoyez-le à un bot Disblock.",
      seoTitle: "Créateur d'embeds Discord — Gratuit, aperçu en direct et JSON | Disblock",
      seoDescription:
        "Créez des embeds Discord avec un aperçu en direct : auteur, titre, champs, couleur, images, pied de page et boutons. Copiez le JSON pour un bot ou un webhook, ou ouvrez-le dans Disblock.",
      hero: {
        eyebrow: "Outil gratuit",
        title: "Créateur d'embeds Discord",
        subtitle:
          "Remplissez l'embed à gauche et voyez-le tel que Discord l'affiche. Chaque champ compte ses caractères selon les limites de Discord, et le JSON est prêt pour un bot ou un webhook.",
      },
      sections: [
        {
          id: "what-is-an-embed",
          heading: "Ce qu'est un embed Discord",
          blocks: [
            {
              type: "p",
              text: "Un embed est la carte à barre colorée que les bots et les webhooks joignent à un message. Il contient un **auteur**, un **titre** qui peut être un lien, une **description**, jusqu'à 25 **champs**, une **miniature**, une grande **image** et un **pied de page** avec une heure facultative. Les membres ne peuvent pas envoyer d'embeds eux-mêmes : seuls les bots et les webhooks le peuvent.",
            },
            {
              type: "p",
              text: "Le texte d'un embed accepte la mise en forme de Discord, liens compris : `[texte](https://example.com)` devient un lien dans la description et dans la valeur des champs. Les mentions s'affichent, mais elles ne notifient personne depuis un embed.",
            },
          ],
        },
        {
          id: "limits",
          heading: "Les limites des embeds Discord",
          blocks: [
            {
              type: "table",
              head: ["Partie", "Limite"],
              rows: [
                ["Titre", "256 caractères"],
                ["Description", "4 096 caractères"],
                ["Champs", "25 par embed"],
                ["Nom / valeur d'un champ", "256 / 1 024 caractères"],
                ["Nom de l'auteur", "256 caractères"],
                ["Texte du pied de page", "2 048 caractères"],
                ["Tout le texte des embeds d'un message", "6 000 caractères"],
                ["Embeds par message", "10"],
                ["Texte du message", "2 000 caractères"],
              ],
            },
            {
              type: "callout",
              tone: "note",
              title: "Au-delà d'une limite, Discord refuse tout le message",
              text: "Il ne coupe pas le texte pour vous. Le créateur passe un compteur en rouge dès qu'une partie est trop longue, pour que vous la corrigiez avant qu'un bot ne l'envoie.",
            },
          ],
        },
        {
          id: "use-the-json",
          heading: "Utiliser le JSON",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "Pour un bot",
                  text: "Le JSON est le corps de l'appel **Create Message** de Discord : `content`, `embeds` et `components`. Passez-le tel quel à la méthode d'envoi de votre bibliothèque.",
                },
                {
                  title: "Pour un webhook",
                  text: "Envoyez le même JSON à l'URL d'un webhook de salon. Un webhook de salon ne peut pas envoyer de boutons qui lancent le code d'un bot : retirez les boutons pour lui.",
                },
                {
                  title: "Dans Disblock",
                  text: "**Ouvrir dans Disblock** ajoute le message à l'un de vos bots sous forme de bloc **répondre avec un embed**, prêt à partir d'une commande slash. Les placeholders comme `{user}` y fonctionnent ; le JSON Discord brut les affiche tels quels.",
                },
              ],
            },
          ],
        },
      ],
      faq: [
        {
          question: "Le créateur d'embeds est-il gratuit ?",
          answer:
            "Oui. Il fonctionne entièrement dans votre navigateur, sans compte, et n'envoie rien à Disblock ni à Discord.",
        },
        {
          question: "Pourquoi la couleur est-elle un nombre dans le JSON ?",
          answer:
            "L'API de Discord lit la couleur d'un embed comme un entier décimal : #5865F2 vaut 5793266. Le créateur la convertit pour vous, et la relit quand vous importez du JSON.",
        },
        {
          question: "Puis-je importer un embed existant ?",
          answer:
            "Oui : collez le JSON d'un message, ou un seul objet embed, dans la zone d'import. Le créateur garde le premier embed et les boutons d'action du message.",
        },
        {
          question: "Un bot Disblock ajoute-t-il quelque chose à mon embed ?",
          answer:
            "Sur le plan Free, Disblock ajoute une petite mention « Made with Disblock » au pied de page du dernier embed d'un message. Pro, Ultra et Max la retirent.",
        },
      ],
    },
    "discord-permissions-calculator": {
      name: "Calculateur de permissions",
      summary:
        "Cochez des permissions Discord pour obtenir leur nombre, décodez un nombre et créez un lien d'invitation de bot.",
      seoTitle: "Calculateur de permissions Discord et lien d'invitation de bot | Disblock",
      seoDescription:
        "Calculez le nombre de permissions Discord à partir de cases à cocher, décodez n'importe quel nombre et générez un lien d'invitation de bot avec les bons scopes. Gratuit, dans votre navigateur.",
      hero: {
        eyebrow: "Outil gratuit",
        title: "Calculateur de permissions Discord",
        subtitle:
          "Cochez les permissions dont un bot a besoin pour obtenir le nombre que Discord attend, ou collez un nombre pour voir ce qu'il accorde. Puis créez le lien d'invitation qui demande exactement celles-là.",
      },
      sections: [
        {
          id: "how-it-works",
          heading: "Comment Discord stocke les permissions",
          blocks: [
            {
              type: "p",
              text: "Chaque permission Discord est un bit d'un grand nombre. **Voir les salons** est le bit 10 (1 024), **Envoyer des messages** le bit 11 (2 048), et un ensemble de permissions est la somme de ses bits : les deux ensemble font 3 072. L'API de Discord écrit ce nombre sous forme de texte, car il ne tient plus dans les entiers de certains langages.",
            },
            {
              type: "p",
              text: "Le calculateur liste chaque permission que Discord documente, groupée comme dans les paramètres du serveur, et fonctionne dans les deux sens : cocher des cases écrit le nombre, saisir un nombre coche les cases.",
            },
          ],
        },
        {
          id: "invite-links",
          heading: "Créer le lien d'invitation",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "Copier l'ID de l'application",
                  text: "Dans le [Discord Developer Portal](https://discord.com/developers/applications), ouvrez votre application : l'**Application ID** est sur sa page General Information.",
                },
                {
                  title: "Garder les deux scopes",
                  text: "`bot` ajoute l'utilisateur du bot avec ses permissions ; `applications.commands` lui permet d'enregistrer des commandes slash. Un bot a besoin des deux.",
                },
                {
                  title: "Ouvrir le lien",
                  text: "Discord demande sur quel serveur ajouter le bot et affiche les permissions choisies. La personne qui l'ajoute doit y avoir la permission **Gérer le serveur**.",
                },
              ],
            },
          ],
        },
        {
          id: "least-privilege",
          heading: "Demander le moins possible",
          blocks: [
            {
              type: "callout",
              tone: "warning",
              title: "Évitez Administrateur",
              text: "**Administrateur** accorde toutes les permissions et ignore les réglages des salons. Si le token du bot fuite un jour, celui qui le détient contrôle le serveur. Demandez plutôt les permissions que le bot utilise.",
            },
            {
              type: "p",
              text: "Un rôle ne peut gérer que les rôles placés en dessous de lui, et un bot ne peut pas accorder une permission qu'il n'a pas. Quand une commande de modération ou de rôles échoue, vérifiez la position du rôle du bot autant que ses permissions : voir le [dépannage](troubleshooting).",
            },
          ],
        },
      ],
      faq: [
        {
          question: "Que signifie permissions=8 dans un lien d'invitation ?",
          answer:
            "8 est le bit 3 seul : Administrateur. Le bot obtiendrait toutes les permissions du serveur, ce dont il a rarement besoin.",
        },
        {
          question: "Pourquoi certains nombres affichent-ils des bits inconnus ?",
          answer:
            "Les bits que Discord n'a pas attribués, ou a retirés, ne correspondent à aucune permission. Discord les ignore ; le calculateur les montre pour que vous les retiriez.",
        },
        {
          question: "Puis-je changer les permissions d'un bot après l'avoir invité ?",
          answer:
            "Oui : modifiez le rôle du bot dans les paramètres du serveur, ou ouvrez un nouveau lien d'invitation avec d'autres permissions. Le lien ne règle que le rôle que Discord crée pour le bot.",
        },
        {
          question: "Quelles permissions un bot Disblock demande-t-il ?",
          answer:
            "Chaque bot Disblock demande Voir les salons, Envoyer des messages, Ajouter des réactions, Voir les anciens messages et Gérer les rôles, plus ce dont ses blocs ont besoin. Sa page de réglages crée le lien pour vous.",
        },
      ],
    },
    "discord-timestamp-generator": {
      name: "Générateur de timestamps",
      summary:
        "Choisissez une date et une heure et obtenez les codes <t:…> de Discord, que chacun lit dans son propre fuseau horaire.",
      seoTitle: "Générateur de timestamps Discord — Dates dynamiques <t:> | Disblock",
      seoDescription:
        "Générez des timestamps Discord : choisissez une date et une heure, copiez le code <t:unix:style>, et chaque membre le voit dans son fuseau horaire et sa langue. Les sept styles.",
      hero: {
        eyebrow: "Outil gratuit",
        title: "Générateur de timestamps Discord",
        subtitle:
          "Choisissez une date et une heure dans votre fuseau horaire. Copiez l'un des sept codes, collez-le dans un message, et chaque membre le lit dans son propre fuseau et sa langue.",
      },
      sections: [
        {
          id: "how-it-works",
          heading: "Comment fonctionnent les timestamps Discord",
          blocks: [
            {
              type: "p",
              text: "Un timestamp Discord est un code comme `<t:1767225600:F>` : le moment en temps Unix (secondes depuis le 1er janvier 1970, UTC) et une lettre pour le style. Discord le remplace par une date écrite pour la personne qui lit : un événement à 20 h à Paris s'affiche 14 h à New York.",
            },
            {
              type: "p",
              text: "Sans lettre de style, Discord utilise `f`, la date et l'heure courtes. `R` se met à jour en direct : « dans 3 heures », puis « il y a 2 minutes ».",
            },
          ],
        },
        {
          id: "where",
          heading: "Où les timestamps fonctionnent",
          blocks: [
            {
              type: "list",
              items: [
                "Dans les messages, des membres, des bots et des webhooks.",
                "Dans la description et la valeur des champs d'un embed. Le pied de page et le nom de l'auteur d'un embed sont du texte brut et affichent le code tel quel.",
                "Dans les réponses d'un bot à une commande slash : un bloc **répondre** de Disblock prend le code comme n'importe quel texte.",
              ],
            },
          ],
        },
      ],
      faq: [
        {
          question: "Quel fuseau horaire le générateur utilise-t-il ?",
          answer:
            "Le vôtre, tel que votre navigateur l'indique. Le code ne contient aucun fuseau : c'est un seul moment, que Discord affiche dans le fuseau de chaque lecteur.",
        },
        {
          question: "Quelle différence entre f et F ?",
          answer:
            "f est la date et l'heure courtes, « 1 janvier 2027 20:00 ». F ajoute le jour de la semaine, « vendredi 1 janvier 2027 20:00 ». La formulation exacte suit la langue de chaque lecteur.",
        },
        {
          question: "Un bot peut-il écrire l'heure actuelle ?",
          answer:
            "Oui. Dans Disblock, écrivez `<t:{now.unix}:R>` dans un message, ou utilisez le bloc de valeur **Discord timestamp** : l'heure est remplie à l'envoi du message.",
        },
      ],
    },
    "discord-text-formatting": {
      name: "Aperçu de mise en forme",
      summary:
        "Tapez du Markdown Discord et voyez le message tel que Discord l'affiche : gras, spoilers, titres, listes, code.",
      seoTitle: "Mise en forme du texte Discord et aperçu Markdown | Disblock",
      seoDescription:
        "Prévisualisez le Markdown Discord en direct : gras, italique, souligné, spoilers, titres, sous-texte, listes, citations, blocs de code, liens masqués et timestamps, avec un aide-mémoire.",
      hero: {
        eyebrow: "Outil gratuit",
        title: "Aperçu de mise en forme Discord",
        subtitle:
          "Écrivez un message avec le Markdown de Discord et voyez son rendu, avant de le publier ou de le mettre dans un bot. L'aide-mémoire insère n'importe quelle syntaxe en un clic.",
      },
      sections: [
        {
          id: "syntax",
          heading: "La mise en forme de Discord en un coup d'œil",
          blocks: [
            {
              type: "p",
              text: "Discord lit un petit Markdown : `**gras**`, `*italique*` ou `_italique_`, `__souligné__`, `~~barré~~`, `||spoiler||` et `` `code` `` dans une ligne ; des titres avec `#`, `##` et `###`, du petit texte avec `-#`, des listes avec `-` ou `1.`, des citations avec `>` (ou `>>>` jusqu'à la fin du message) et des blocs de code entre trois accents graves.",
            },
            {
              type: "p",
              text: "Les styles se combinent : `***gras italique***`, `__*italique souligné*__`. Une barre oblique inversée affiche un symbole tel quel : `\\*pas en italique\\*`.",
            },
          ],
        },
        {
          id: "bots",
          heading: "La mise en forme dans les messages d'un bot",
          blocks: [
            {
              type: "p",
              text: "Les bots utilisent la même syntaxe. Les liens masqués, `[texte](https://example.com)`, fonctionnent dans les messages et la description des embeds. Les mentions comme `<@id>` et `<#id>` s'affichent par leur nom ; qui reçoit une notification dépend du champ `allowed_mentions` du message.",
            },
            {
              type: "callout",
              tone: "tip",
              title: "Dans Disblock",
              text: "Chaque champ de texte d'un bloc **répondre** ou **envoyer un message** accepte cette syntaxe, et son aperçu l'affiche de la même façon. Les placeholders comme `{user}` sont remplis à l'envoi : voir [messages et placeholders](messages-and-placeholders).",
            },
          ],
        },
      ],
      faq: [
        {
          question: "Les titres et le sous-texte fonctionnent-ils partout ?",
          answer:
            "Dans les messages, oui, des membres comme des bots. Dans un embed, utilisez-les dans la description et la valeur des champs ; le pied de page et le nom de l'auteur restent du texte brut.",
        },
        {
          question: "Pourquoi mon tiret bas ne met-il pas en italique ?",
          answer:
            "Discord ignore les tirets bas à l'intérieur des mots, pour que les noms_en_snake_case restent lisibles. Mettez des espaces ou de la ponctuation autour de _votre texte_ pour l'italique.",
        },
        {
          question: "L'aperçu envoie-t-il quelque chose ?",
          answer:
            "Non. Il fonctionne dans votre navigateur ; seules les images des émojis personnalisés viennent des serveurs de Discord, rien d'autre ne quitte la page.",
        },
      ],
    },
  },
  ui: {
    "discord-embed-builder": {
      editorHeading: "Embed",
      previewHeading: "Aperçu",
      botName: "Votre bot",
      reset: "Recommencer",
      content: "Texte du message",
      contentHint: "Affiché au-dessus de l'embed. Facultatif.",
      embed: "Embed",
      author: "Auteur",
      authorName: "Nom de l'auteur",
      authorUrl: "Lien de l'auteur",
      authorIconUrl: "URL de l'icône de l'auteur",
      title: "Titre",
      titleUrl: "Lien du titre",
      description: "Description",
      color: "Couleur",
      colorSwatch: (hex) => `Utiliser la couleur ${hex}`,
      timestamp: "Afficher l'heure d'envoi dans le pied de page",
      images: "Images",
      thumbnailUrl: "URL de la miniature",
      imageUrl: "URL de l'image",
      footer: "Pied de page",
      footerText: "Texte du pied de page",
      footerIconUrl: "URL de l'icône du pied de page",
      fields: "Champs",
      addField: "Ajouter un champ",
      fieldName: "Nom",
      fieldValue: "Valeur",
      fieldInline: "En ligne",
      removeField: (index) => `Retirer le champ ${index}`,
      buttons: "Boutons",
      addButton: "Ajouter un bouton",
      buttonLabel: "Texte",
      buttonStyle: "Style",
      buttonId: "ID personnalisé",
      removeButton: (index) => `Retirer le bouton ${index}`,
      buttonStyles: {
        primary: "Blurple",
        secondary: "Gris",
        success: "Vert",
        danger: "Rouge",
      },
      characters: (used, limit) => `${used.toLocaleString("fr")} / ${limit.toLocaleString("fr")}`,
      totalCharacters: (used, limit) =>
        `${used.toLocaleString("fr")} sur ${limit.toLocaleString("fr")} caractères dans l'embed`,
      overLimit: "Au-delà de la limite de Discord : Discord refuserait ce message.",
      jsonHeading: "JSON",
      jsonHint: "Le corps d'un appel Create Message, pour un bot ou un webhook.",
      copyJson: "Copier le JSON",
      downloadJson: "Télécharger",
      importHeading: "Importer du JSON",
      importLabel: "Collez un message ou un embed en JSON",
      importButton: "Importer",
      imported: "Importé. Le créateur garde le premier embed et ses boutons d'action.",
      importErrors: {
        invalid_json: "Ce n'est pas du JSON valide.",
        not_a_message: "Ce JSON n'est ni un message ni un embed.",
      },
      openHeading: "L'utiliser dans un bot",
      openText:
        "Connectez-vous avec Discord, choisissez l'un de vos bots, et le message arrive dans son éditeur sous forme de bloc.",
      openButton: "Ouvrir dans Disblock",
      sample: {
        content: "",
        title: "Bienvenue sur le serveur !",
        description:
          "Salut {user}, content de te voir ici.\nLis le règlement, puis choisis tes rôles dans #roles.",
        authorName: "L'équipe du serveur",
        footerText: "Amuse-toi bien",
        fields: [
          { name: "Règlement", value: "Sois sympa, pas de spam.", inline: true },
          { name: "Aide", value: "Demande dans #support.", inline: true },
        ],
        buttons: [{ label: "Choisir mes rôles", style: "primary", id: "get_roles" }],
      },
    },
    "discord-permissions-calculator": {
      bitfieldLabel: "Nombre de permissions",
      bitfieldHint: "Saisissez ou collez un nombre pour voir ce qu'il accorde.",
      invalidBitfield: "Un nombre de permissions est un entier, uniquement des chiffres.",
      unknownBits: (bits) =>
        `Bits inconnus ${bits} : ils ne correspondent à aucune permission Discord.`,
      selected: (count) =>
        `${count} permission${count > 1 ? "s" : ""} sélectionnée${count > 1 ? "s" : ""}`,
      selectAll: "Tout cocher",
      clear: "Tout décocher",
      presetsLabel: "Partir de",
      presets: {
        disblock: "Défaut de Disblock",
        moderation: "Bot de modération",
        readOnly: "Lecture seule",
        administrator: "Administrateur",
      },
      groups: {
        general: "Serveur",
        membership: "Membres",
        text: "Salons textuels",
        voice: "Salons vocaux",
        events: "Événements",
        advanced: "Avancé",
      },
      administratorWarning:
        "Administrateur accorde toutes les permissions et ignore les réglages des salons. Évitez-le pour un bot.",
      inviteHeading: "Lien d'invitation",
      clientIdLabel: "ID de l'application",
      clientIdHint: "Dans le Developer Portal, General Information.",
      invalidClientId: "Un ID d'application fait 17 à 20 chiffres.",
      guildIdLabel: "ID du serveur (facultatif)",
      guildIdHint: "Présélectionne le serveur sur la page de Discord.",
      scopesLabel: "Scopes",
      scopes: {
        bot: "bot : ajouter l'utilisateur du bot",
        commands: "applications.commands : commandes slash",
      },
      inviteLink: "Lien d'invitation",
      openInvite: "Ouvrir sur Discord",
      copyLink: "Copier le lien",
    },
    "discord-timestamp-generator": {
      dateLabel: "Date",
      timeLabel: "Heure",
      now: "Maintenant",
      timeZone: (zone) => `Dans votre fuseau horaire : ${zone}`,
      unixLabel: "Temps Unix (secondes)",
      invalidUnix: "Un temps Unix est un nombre entier de secondes.",
      tableCaption: "Codes de timestamp Discord pour le moment choisi",
      styleColumn: "Style",
      codeColumn: "Code",
      previewColumn: "Ce que voient les membres",
      styles: {
        t: "Heure courte",
        T: "Heure longue",
        d: "Date courte",
        D: "Date longue",
        f: "Date et heure courtes",
        F: "Date et heure longues",
        R: "Relatif",
      },
      copyCode: (style) => `Copier le code « ${style} »`,
    },
    "discord-text-formatting": {
      inputLabel: "Message",
      inputHint: "Markdown Discord. Les mentions et les timestamps utilisent les codes de Discord.",
      previewHeading: "Aperçu",
      botName: "Vous",
      reset: "Revenir à l'exemple",
      sample:
        "# Événement de la semaine\nLa **soirée jeux** commence <t:1767294000:R>, *vendredi*.\n-# Apportez à grignoter, pas de spoilers : ||le boss a deux phases||\n\n## Pour participer\n1. Prenez le rôle __Événements__\n2. Rejoignez le salon vocal\n- Une question ? Posez-la dans <#123456789012345678>\n\n> La semaine dernière : 14 joueurs\n`/rank` affiche vos points.",
      cheatSheetHeading: "Aide-mémoire",
      syntaxColumn: "Saisie",
      resultColumn: "Résultat",
      insert: (name) => `Insérer : ${name}`,
      cheatSheet: [
        { name: "gras", syntax: "**gras**" },
        { name: "italique", syntax: "*italique*" },
        { name: "souligné", syntax: "__souligné__" },
        { name: "barré", syntax: "~~barré~~" },
        { name: "spoiler", syntax: "||spoiler||" },
        { name: "code en ligne", syntax: "`code`" },
        { name: "titre", syntax: "# Titre" },
        { name: "sous-texte", syntax: "-# petit texte" },
        { name: "liste", syntax: "- élément" },
        { name: "citation", syntax: "> citation" },
        { name: "lien masqué", syntax: "[Disblock](https://disblock.org)" },
        { name: "timestamp", syntax: "<t:1767225600:R>" },
      ],
      length: (used, limit) =>
        `${used.toLocaleString("fr")} / ${limit.toLocaleString("fr")} caractères`,
    },
  },
};
