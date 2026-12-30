/** The free Discord tools in French: a chunk of its own, loaded by the French tool pages only. */
import { message } from "../i18n/catalog.ts";
import type { ToolsCopy } from "./toolsData.ts";

export const TOOLS_FR: ToolsCopy = {
  index: {
    seo: {
      title: "Outils Discord gratuits : embeds, permissions | Disblock",
      description:
        "Outils Discord gratuits dans votre navigateur : embeds, composants, commandes slash, permissions, snowflakes, couleurs, timestamps et mise en forme.",
    },
    hero: {
      eyebrow: "Outils Discord gratuits",
      title: "De petits outils pour Discord, gratuits et dans votre navigateur",
      subtitle:
        "Créez un embed, calculez les permissions d'un bot, écrivez une date que chacun lit dans son propre fuseau horaire, vérifiez le rendu d'un message. Sans connexion, rien n'est envoyé nulle part.",
    },
    open: message.fr("Ouvrir l'outil {name}", "name"),
  },
  common: {
    breadcrumb: "Outils",
    browserOnly:
      "Fonctionne entièrement dans votre navigateur : rien de ce que vous saisissez n'est envoyé à Disblock ni à Discord.",
    toolLabel: message.fr("{name}", "name"),
    faqHeading: "Questions",
    relatedHeading: "Aller plus loin",
    relatedTools: "Autres outils gratuits",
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
      seoTitle: "Créateur d'embeds Discord — Aperçu et JSON | Disblock",
      seoDescription:
        "Créez des embeds Discord avec un aperçu en direct : champs, couleur, images et boutons. Copiez le JSON pour un bot ou un webhook.",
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
            "Sur le plan Free, Disblock ajoute une petite mention « Made with Disblock » en pied de page du dernier embed d'un message quand il n'en a pas. Nano, Starter, Pro, Ultra et Max la retirent.",
        },
      ],
    },
    "discord-permissions-calculator": {
      name: "Calculateur de permissions",
      summary:
        "Cochez des permissions Discord pour obtenir leur nombre, décodez un nombre et créez un lien d'invitation de bot.",
      seoTitle: "Calculateur de permissions et invitation Discord | Disblock",
      seoDescription:
        "Calculez le nombre de permissions Discord avec des cases à cocher, décodez n'importe quel nombre et générez un lien d'invitation de bot.",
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
      seoTitle: "Générateur de timestamps Discord — <t:> | Disblock",
      seoDescription:
        "Choisissez une date et copiez le code <t:unix:style> : chaque membre Discord le voit dans son fuseau horaire et sa langue. Les sept styles.",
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
        "Prévisualisez le Markdown Discord en direct : gras, italique, spoilers, titres, listes, citations, blocs de code et liens, avec un aide-mémoire.",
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
          id: "quotes-and-code",
          heading: "Citations et blocs de code",
          blocks: [
            {
              type: "p",
              text: "Pour citer une ligne, commencez-la par `>` et une espace. Pour citer tout le texte jusqu'à la fin du message, écrivez une seule fois `>>>` et une espace. Sans l'espace, Discord affiche le symbole tel quel.",
            },
            {
              type: "p",
              text: "Pour un bloc de code, mettez trois accents graves sur une ligne, votre texte en dessous, puis trois accents graves pour fermer. Un nom de langage juste après les trois premiers, comme `js`, `python` ou `json`, colore le code sur Discord. Rien n'est mis en forme dans un bloc de code : il montre donc aussi du Markdown tel que vous l'avez tapé.",
            },
          ],
        },
        {
          id: "unsupported",
          heading: "Ce que le Markdown de Discord ne fait pas",
          blocks: [
            {
              type: "p",
              text: "Discord ne reprend qu'une partie du Markdown de GitHub ou d'un README. Quand vous collez un texte écrit ailleurs, changez d'abord ceci :",
            },
            {
              type: "table",
              head: ["Markdown", "Sur Discord", "À la place"],
              rows: [
                [
                  "Tableaux",
                  "Affichés tels quels, avec leurs barres",
                  "Un bloc de code, qui garde les colonnes alignées",
                ],
                [
                  "`![texte](https://example.com/a.png)`",
                  "Pas d'image dans le texte",
                  "Joignez l'image, ou placez-la dans un embed",
                ],
                ["`---`", "Trois tirets, pas de ligne", "Un titre ou une ligne vide"],
                ["`####` et au-delà", "Affiché tel quel", "`###`, le plus petit titre, ou du gras"],
              ],
            },
            {
              type: "p",
              text: "Pour des colonnes, une barre de couleur ou une image, composez une carte dans le [créateur d'embeds](tools/discord-embed-builder). Pour une date que chacun lit dans son fuseau horaire, prenez le [générateur de timestamps](tools/discord-timestamp-generator).",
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
    "discord-components-builder": {
      name: "Créateur de composants",
      summary:
        "Assemblez des rangées de boutons et des menus de sélection Discord avec aperçu en direct, validation et export JSON.",
      seoTitle: "Créateur de boutons et menus Discord — JSON | Disblock",
      seoDescription:
        "Construisez des boutons et des menus Discord avec un aperçu en direct. Vérifiez les limites, exportez le JSON ou ouvrez le tout dans Disblock.",
      hero: {
        eyebrow: "Outil gratuit",
        title: "Créateur de composants Discord",
        subtitle:
          "Composez jusqu'à cinq rangées de boutons et menus de sélection, vérifiez chaque limite Discord et l'unicité des custom_id, exportez le JSON ou ouvrez-le dans Disblock.",
      },
      sections: [
        {
          id: "action-rows",
          heading: "Comment fonctionnent les rangées Discord",
          blocks: [
            {
              type: "p",
              text: "Discord organise les composants interactifs dans un maximum de **5 rangées (action rows)** par message. Chaque rangée contient soit jusqu'à **5 boutons**, soit **1 menu de sélection** (texte, utilisateur, rôle, mentionnable ou salon).",
            },
            {
              type: "table",
              head: ["Élément", "Limite"],
              rows: [
                ["Rangées par message", "5"],
                ["Boutons par rangée", "5"],
                ["Libellé de bouton", "80 caractères"],
                ["URL d'un bouton lien", "512 caractères (`http://` ou `https://`)"],
                ["Custom ID", "100 caractères, unique dans le message"],
                ["Placeholder d'un menu", "150 caractères"],
                ["Options d'un menu texte", "1 à 25 (libellé, valeur, description max 100 car.)"],
              ],
            },
          ],
        },
        {
          id: "use-components",
          heading: "Utiliser le JSON des composants",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "Pour un bot",
                  text: "Passez le tableau exporté dans le champ `components` d'un message ou d'une réponse d'interaction Discord.",
                },
                {
                  title: "Importer des rangées existantes",
                  text: "Collez un tableau `components` ou le JSON d'un message complet pour le modifier et le valider selon les règles Discord.",
                },
                {
                  title: "Dans Disblock",
                  text: "**Ouvrir dans Disblock** ajoute un bloc **répondre avec embed** portant toutes vos rangées ; associez ensuite chaque ID à son [déclencheur de composant](triggers#components).",
                },
              ],
            },
          ],
        },
      ],
      faq: [
        {
          question: "Un bouton lien peut-il avoir un custom_id ?",
          answer:
            "Non. Discord refuse un bouton lien (`style: 5`) qui définit `custom_id`, et refuse un bouton interactif (`style: 1–4`) qui définit `url`.",
        },
        {
          question: "Pourquoi chaque custom_id doit-il être unique ?",
          answer:
            "Discord exige que chaque composant interactif d'un même message ait un `custom_id` distinct afin d'identifier quel bouton ou menu a été utilisé.",
        },
        {
          question: "Un webhook de salon peut-il envoyer des boutons ou des menus ?",
          answer:
            "Un webhook lié à une application peut envoyer des boutons lien, mais les boutons interactifs et les menus de sélection nécessitent un bot pour répondre aux clics.",
        },
      ],
    },
    "discord-snowflake-decoder": {
      name: "Décodeur de Snowflake",
      summary:
        "Convertissez tout ID Discord, mention ou lien de message en date exacte, worker, process et incrément, ou convertissez une date en ID.",
      seoTitle: "Décodeur de snowflake Discord — ID vers date | Disblock",
      seoDescription:
        "Décodez un ID snowflake Discord, une mention ou un lien de message : date locale et UTC, worker, process et incrément. Ou trouvez l'ID d'une date.",
      hero: {
        eyebrow: "Outil gratuit",
        title: "Décodeur de Snowflake Discord",
        subtitle:
          "Collez un ID Discord (utilisateur, salon, rôle, serveur, message), une mention ou un lien de message pour connaître sa date de création, générer un timestamp ou convertir une date en ID.",
      },
      sections: [
        {
          id: "how-snowflakes-work",
          heading: "Ce que contient un snowflake Discord",
          blocks: [
            {
              type: "p",
              text: "Chaque identifiant Discord est un entier sur 64 bits appelé **snowflake**. Ses 42 bits de poids fort stockent les millisecondes écoulées depuis l'époque Discord (`2015-01-01T00:00:00.000Z`, soit `1420070400000` ms), suivies du worker, du process et de l'incrément dans la milliseconde.",
            },
            {
              type: "table",
              head: ["Bits", "Signification"],
              rows: [
                [
                  "63..22 (42 bits)",
                  "Millisecondes depuis l'époque Discord (`(id >> 22) + 1420070400000`)",
                ],
                ["21..17 (5 bits)", "Worker ID interne (`(id & 0x3E0000) >> 17`)"],
                ["16..12 (5 bits)", "Process ID interne (`(id & 0x1F000) >> 12`)"],
                ["11..0 (12 bits)", "Incrément dans la même milliseconde (`id & 0xFFF`)"],
              ],
            },
          ],
        },
        {
          id: "date-to-id",
          heading: "Convertir une date en snowflake",
          blocks: [
            {
              type: "p",
              text: "Les endpoints d'historique et de journaux d'audit Discord paginent avec des ID `before`, `after` et `around`. Mettre les 22 bits inférieurs à zéro donne le plus petit snowflake créé à cet instant ou après.",
            },
          ],
        },
      ],
      faq: [
        {
          question: "Un ID Discord révèle-t-il des données personnelles ?",
          answer:
            "Non. Un snowflake ne contient que l'instant de création du compte, serveur, salon ou message et des compteurs internes à Discord.",
        },
        {
          question: "Puis-je coller directement un lien de message Discord ?",
          answer:
            "Oui. Le décodeur extrait les ID de serveur, salon et message depuis un lien `discord.com/channels/...`, ainsi que les mentions `<@...>`, `<@&...>` et `<#...>`.",
        },
        {
          question: "Pourquoi les dates avant 2015 sont-elles refusées ?",
          answer:
            "L'époque des snowflakes Discord débute le 1er janvier 2015 à 00:00:00 UTC (`1420070400000`). Les dates antérieures n'ont pas de snowflake valide.",
        },
      ],
    },
    "discord-color-picker": {
      name: "Sélecteur de couleur",
      summary:
        "Convertissez hex, entier Discord, RGB et HSL, parcourez les 20 couleurs de rôle et la palette Discord, vérifiez le contraste et ouvrez dans l'éditeur d'embeds.",
      seoTitle: "Couleurs Discord pour embeds et rôles | Disblock",
      seoDescription:
        "Choisissez une couleur d'embed ou de rôle Discord : conversions hex, décimal, RGB et HSL, contraste en thème sombre et clair, 20 couleurs de rôle.",
      hero: {
        eyebrow: "Outil gratuit",
        title: "Sélecteur de couleur Discord",
        subtitle:
          "Convertissez toute couleur entre hex `#RRGGBB`, entier 24 bits de l'API Discord, RGB et HSL. Prévisualisez la barre d'embed et le nom de rôle sur les thèmes sombre et clair de Discord.",
      },
      sections: [
        {
          id: "integers-and-roles",
          heading: "Comment Discord stocke les couleurs",
          blocks: [
            {
              type: "p",
              text: "L'API Discord attend un entier 24 bits compris entre `0` et `16777215` (`0xFFFFFF`) au lieu d'un code `#RRGGBB`. Par exemple, le Blurple Discord `#5865F2` vaut `5793266`.",
            },
            {
              type: "callout",
              tone: "note",
              title: "0 signifie « aucune couleur » pour les rôles",
              text: "Sur un embed, `0` affiche une barre noire (`#000000`). Sur un **rôle** Discord, `0` signifie qu'aucune couleur n'est définie et que le nom garde la couleur par défaut du thème.",
            },
          ],
        },
        {
          id: "contrast",
          heading: "Lisibilité des rôles en thème sombre et clair",
          blocks: [
            {
              type: "p",
              text: "Vos membres utilisent Discord en thème sombre (`#313338`) ou en thème clair (`#FFFFFF`). Vérifier le ratio de contraste WCAG sur les deux fonds évite les noms de rôles illisibles.",
            },
          ],
        },
      ],
      faq: [
        {
          question: "Comment utiliser la couleur choisie dans un embed ?",
          answer:
            "Copiez l'entier pour le JSON de l'API Discord (`\"color\": 5793266`), ou cliquez sur **Utiliser dans le créateur d'embeds** pour l'ouvrir avec cette couleur.",
        },
        {
          question: "Les 20 couleurs de rôle sont-elles celles de Discord ?",
          answer:
            "Oui. Elles correspondent aux deux rangées de dix couleurs prédéfinies dans l'éditeur de rôles de Discord.",
        },
        {
          question: "Quel ratio de contraste viser pour un nom de rôle ?",
          answer:
            "WCAG AA recommande au moins 4,5:1 pour du texte courant. Les couleurs très sombres ou très claires échouent souvent sur l'un des deux thèmes.",
        },
      ],
    },
    "discord-slash-command-builder": {
      name: "Générateur de commandes slash",
      summary:
        "Construisez et validez une commande CHAT_INPUT avec options, choix, sous-commandes et permissions, exportez le JSON PUT et curl, ou ouvrez dans Disblock.",
      seoTitle: "Générateur de commandes slash Discord — JSON | Disblock",
      seoDescription:
        "Créez des commandes slash Discord et vérifiez toutes les limites : options, choix, sous-commandes. Exportez en JSON et curl, ou dans Disblock.",
      hero: {
        eyebrow: "Outil gratuit",
        title: "Générateur de commandes slash Discord",
        subtitle:
          "Configurez une commande `CHAT_INPUT`, ses options, choix, bornes, sous-commandes et permissions par défaut. Validez tout JSON avec son chemin exact, copiez le `PUT` ou ouvrez dans Disblock.",
      },
      sections: [
        {
          id: "command-limits",
          heading: "Les règles Discord vérifiées ici",
          blocks: [
            {
              type: "table",
              head: ["Règle", "Limite Discord"],
              rows: [
                ["Noms de commande et d'option", "1–32 car., minuscules `a–z`, `0–9`, `-` ou `_`"],
                ["Descriptions et noms de choix", "1–100 caractères"],
                ["Valeurs de choix texte", "1–100 caractères"],
                ["Options, choix, sous-commandes ou groupes", "25 maximum par niveau"],
                [
                  "Texte total de la commande",
                  "4 000 caractères max (noms, descriptions et choix texte)",
                ],
                [
                  "Ordre et exclusivité",
                  "Options requises d'abord ; choix fixes et autocomplétion exclusifs",
                ],
                ["Imbrication", "Les groupes de sous-commandes ont 1 niveau au maximum"],
              ],
            },
          ],
        },
        {
          id: "deploy-command",
          heading: "Enregistrer ou importer la commande",
          blocks: [
            {
              type: "steps",
              items: [
                {
                  title: "Valider en direct",
                  text: "Chaque erreur indique son chemin JSON (comme `options[1].choices[0].value` ou `$` pour la limite de 4 000 caractères) afin de la corriger avant l'appel API.",
                },
                {
                  title: "Enregistrer avec PUT",
                  text: "Copiez le tableau JSON ou la commande `curl` pour `PUT /applications/{id}/commands` afin de mettre à jour les commandes globales de votre bot.",
                },
                {
                  title: "Dans Disblock",
                  text: "**Ouvrir dans Disblock** importe la commande comme déclencheur `slash_command` ou `slash_subcommand` avec ses blocs d'options. Les champs propres à l'API Discord non conservés sont listés avant l'import.",
                },
              ],
            },
          ],
        },
      ],
      faq: [
        {
          question: "Pourquoi le JSON exporté est-il entouré d'un tableau ?",
          answer:
            "L'endpoint `PUT /applications/{id}/commands` de Discord attend un tableau JSON de commandes. L'importateur accepte aussi bien un objet commande seul qu'un tableau.",
        },
        {
          question: "Comment Discord compte-t-il les 4 000 caractères ?",
          answer:
            "Discord additionne la longueur des `name` et `description` de la commande, de chaque option, sous-commande et groupe, ainsi que le `name` et la `value` texte de chaque choix.",
        },
        {
          question: "Une commande peut-elle mélanger options directes et sous-commandes ?",
          answer:
            "Non. Dès qu'une commande contient des sous-commandes ou groupes, toutes les options doivent se trouver dans les sous-commandes.",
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
      colorSwatch: message.fr("Utiliser la couleur {hex}", "hex"),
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
      removeField: message.fr("Retirer le champ {index}", "index"),
      buttons: "Boutons",
      addButton: "Ajouter un bouton",
      buttonLabel: "Texte",
      buttonStyle: "Style",
      buttonId: "ID personnalisé",
      removeButton: message.fr("Retirer le bouton {index}", "index"),
      buttonStyles: {
        primary: "Blurple",
        secondary: "Gris",
        success: "Vert",
        danger: "Rouge",
      },
      characters: message.fr("{used, number} / {limit, number}", "used", "limit"),
      totalCharacters: message.fr(
        "{used, number} sur {limit, number} caractères dans l'embed",
        "used",
        "limit",
      ),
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
      unknownBits: message.fr(
        "Bits inconnus {bits} : ils ne correspondent à aucune permission Discord.",
        "bits",
      ),
      selected: message.fr(
        "{count, plural, one {# permission sélectionnée} other {# permissions sélectionnées}}",
        "count",
      ),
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
      timeZone: message.fr("Dans votre fuseau horaire : {zone}", "zone"),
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
      copyCode: message.fr("Copier le code « {style} »", "style"),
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
      insert: message.fr("Insérer : {name}", "name"),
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
      length: message.fr("{used, number} / {limit, number} caractères", "used", "limit"),
    },
    "discord-components-builder": {
      editorHeading: "Rangées de composants",
      previewHeading: "Aperçu",
      botName: "Votre bot",
      reset: "Recommencer",
      contentLabel: "Texte du message (facultatif en JSON, utilisé à l'ouverture dans Disblock)",
      contentHint: "Un message Discord a besoin d'un texte ou d'un embed avec ses composants.",
      rowsCount: message.fr("{used} / {limit} rangées", "used", "limit"),
      addButtonRow: "Ajouter une rangée de boutons",
      addSelectRow: "Ajouter un menu texte",
      addEntitySelectRow: "Ajouter un menu membre / rôle / salon",
      rowTitle: message.fr("Rangée {index}", "index"),
      buttonsRowLabel: "Boutons",
      selectRowLabel: "Menu de sélection texte",
      entitySelectRowLabel: "Menu de sélection d'entités",
      removeRow: message.fr("Retirer la rangée {index}", "index"),
      addButton: "Ajouter un bouton",
      removeButton: message.fr("Retirer le bouton {index}", "index"),
      buttonKindLabel: "Type",
      buttonKinds: { action: "Interactif", link: "Lien (URL)" },
      buttonLabel: "Libellé",
      buttonStyle: "Style",
      buttonStyles: {
        primary: "Blurple",
        secondary: "Gris",
        success: "Vert",
        danger: "Rouge",
      },
      buttonId: "Custom ID",
      buttonUrl: "URL",
      buttonEmoji: "Émoji (facultatif)",
      disabledLabel: "Désactivé",
      menuId: "Custom ID",
      placeholderLabel: "Placeholder",
      minValuesLabel: "Min valeurs",
      maxValuesLabel: "Max valeurs",
      optionsLabel: "Options",
      addOption: "Ajouter une option",
      removeOption: message.fr("Retirer l'option {index}", "index"),
      optionLabel: "Libellé",
      optionValue: "Valeur",
      optionDescription: "Description",
      optionEmoji: "Émoji",
      optionDefault: "Par défaut",
      entityKindLabel: "Type de sélecteur",
      entityKinds: {
        user: "Membres",
        role: "Rôles",
        mentionable: "Membres et rôles",
        channel: "Salons",
      },
      channelTypesLabel: "Types de salons (facultatif)",
      channelTypes: {
        text: "Texte",
        voice: "Vocal",
        announcement: "Annonces",
        forum: "Forum",
        stage: "Conférence",
        category: "Catégorie",
        media: "Média",
      },
      validationHeading: "Validation",
      validationOk:
        "Valide : toutes les limites Discord et l'unicité des custom_id sont respectées.",
      errors: {
        too_many_rows: message.fr("Au plus {limit} rangées par message.", "limit"),
        empty_row: message.fr("Une rangée ne peut pas être vide."),
        too_many_buttons: message.fr("Une rangée peut contenir au plus {limit} boutons.", "limit"),
        empty_button: message.fr("Un bouton a besoin d'un libellé ou d'un émoji."),
        button_label_too_long: message.fr(
          "Le libellé du bouton dépasse {limit} caractères.",
          "limit",
        ),
        missing_custom_id: message.fr("Les composants interactifs exigent un custom_id."),
        custom_id_too_long: message.fr("Le custom_id dépasse {limit} caractères.", "limit"),
        duplicate_custom_id: message.fr(
          "Le custom_id « {id} » est déjà utilisé dans ce message.",
          "id",
        ),
        action_button_has_url: message.fr("Un bouton interactif ne peut pas avoir d'URL."),
        link_button_has_custom_id: message.fr("Un bouton lien ne peut pas avoir de custom_id."),
        invalid_button_url: message.fr(
          "L'URL d'un bouton lien doit commencer par http:// ou https://.",
        ),
        button_url_too_long: message.fr(
          "L'URL du bouton lien dépasse {limit} caractères.",
          "limit",
        ),
        select_placeholder_too_long: message.fr(
          "Le placeholder dépasse {limit} caractères.",
          "limit",
        ),
        missing_select_options: message.fr("Un menu texte doit contenir au moins 1 option."),
        too_many_select_options: message.fr(
          "Un menu peut contenir au plus {limit} options.",
          "limit",
        ),
        select_min_invalid: message.fr("min_values doit être compris entre 0 et {limit}.", "limit"),
        select_max_invalid: message.fr("max_values doit être compris entre 1 et {limit}.", "limit"),
        select_min_exceeds_max: message.fr("min_values ne peut pas dépasser max_values."),
        select_max_exceeds_options: message.fr(
          "max_values ne peut pas dépasser le nombre d'options ({count}).",
          "count",
        ),
        option_label_missing: message.fr("Le libellé de l'option est obligatoire."),
        option_label_too_long: message.fr(
          "Le libellé de l'option dépasse {limit} caractères.",
          "limit",
        ),
        option_value_missing: message.fr("La valeur de l'option est obligatoire."),
        option_value_too_long: message.fr(
          "La valeur de l'option dépasse {limit} caractères.",
          "limit",
        ),
        duplicate_option_value: message.fr(
          "La valeur d'option « {val} » est en double dans ce menu.",
          "val",
        ),
        option_description_too_long: message.fr(
          "La description dépasse {limit} caractères.",
          "limit",
        ),
        too_many_default_options: message.fr(
          "Au plus {max} option(s) peuvent être sélectionnées par défaut (max_values).",
          "max",
        ),
        channel_types_not_allowed: message.fr(
          "channel_types s'applique uniquement aux menus de sélection de salons.",
        ),
        mixed_row_components: message.fr(
          "Un menu de sélection doit occuper sa propre rangée seul.",
        ),
        unsupported_component: message.fr(
          "Type ou style de composant manquant ou non pris en charge.",
        ),
      },
      jsonHeading: "JSON Discord",
      jsonHint: "Le tableau `components` pour Create Message ou une réponse d'interaction Discord.",
      copyJson: "Copier le JSON",
      downloadJson: "Télécharger .json",
      importHeading: "Importer un JSON",
      importLabel: "Collez un tableau components, une rangée ou le JSON d'un message",
      importButton: "Importer",
      imported: "Importé dans l'éditeur.",
      importErrors: {
        invalid_json: "Ce texte n'est pas un JSON valide.",
        not_components: "Attendu : un tableau components, une rangée ou un objet message.",
      },
      openHeading: "L'utiliser dans un bot",
      openText:
        "Ajoute un bloc de réponse avec tous ces boutons et menus à l'un de vos bots dans Disblock.",
      openButton: "Ouvrir dans Disblock",
      adjustmentsNote: "Ajustements pour l'éditeur de blocs :",
      adjustments: {
        min_values_zero: "min_values = 0 devient 1 dans l'éditeur de blocs.",
        multiple_channel_types:
          "Les menus de salons de l'éditeur de blocs gardent uniquement le premier filtre.",
      },
      sampleContent: "Besoin d'aide ? Choisissez une action ci-dessous.",
      sampleRows: [
        {
          type: "buttons",
          buttons: [
            {
              type: "action",
              id: "ticket_open",
              label: "Ouvrir un ticket",
              style: "primary",
              emoji: "🎫",
              disabled: false,
            },
            {
              type: "link",
              url: "https://disblock.org/fr/docs",
              label: "Lire la doc",
              disabled: false,
            },
          ],
        },
        {
          type: "select_menu",
          id: "ticket_topic",
          placeholder: "Choisir un sujet…",
          min_values: 1,
          max_values: 1,
          disabled: false,
          options: [
            {
              label: "Support général",
              value: "support",
              description: "Poser une question à l'équipe",
              default: false,
            },
            {
              label: "Signaler un bug",
              value: "bug",
              description: "Signaler un souci sur le serveur",
              default: false,
            },
          ],
        },
      ],
    },
    "discord-snowflake-decoder": {
      decodeHeading: "Décoder un ID, une mention ou un lien Discord",
      inputLabel: "ID snowflake, mention ou lien de message",
      inputHint:
        "Accepte un ID numérique, `<@id>`, `<@&id>`, `<#id>` ou `discord.com/channels/...`.",
      loadExample: "Charger l'exemple Discord",
      clear: "Effacer",
      emptyState: "Collez un ID, une mention ou un lien de message ci-dessus pour lire sa date.",
      invalidInput: "Aucun snowflake Discord valide trouvé dans cette saisie.",
      kinds: {
        id: "ID Snowflake",
        user: "Mention utilisateur",
        role: "Mention de rôle",
        channel: "Salon",
        emoji: "Émoji personnalisé",
        command: "Commande slash",
        guild: "Serveur",
        message: "Message",
      },
      localDateLabel: "Votre heure locale",
      utcDateLabel: "Heure UTC",
      ageLabel: "Ancienneté",
      timestampCodeLabel: "Timestamp Discord",
      workerLabel: "Worker ID",
      processLabel: "Process ID",
      incrementLabel: "Incrément",
      timeZone: message.fr("Fuseau horaire : {zone}", "zone"),
      reverseHeading: "Date vers ID snowflake",
      reverseHint:
        "Calcule le plus petit snowflake créé à cet instant ou après, utile pour paginer l'API Discord avec `before` et `after`.",
      dateLabel: "Date",
      timeLabel: "Heure",
      now: "Maintenant",
      reverseResultLabel: "Plus petit snowflake à partir de cet instant",
      beforeEpochError: "Choisissez une date à partir du 1er janvier 2015 (époque Discord).",
      sampleInput: "175928847299117063",
    },
    "discord-color-picker": {
      pickerHeading: "Choisir et convertir",
      colorInputLabel: "Sélecteur visuel",
      hexLabel: "Hex (#RRGGBB)",
      intLabel: "Entier Discord (0–16777215)",
      rgbLabel: "RGB",
      hslLabel: "HSL",
      invalidHex: "Entrez un code hex à 6 chiffres comme #5865F2.",
      invalidInt: "Entrez un entier entre 0 et 16777215.",
      invalidRgb: "Entrez trois composantes 0–255, ex. 88, 101, 242.",
      invalidHsl: "Entrez teinte (0–360), saturation (0–100%), luminosité (0–100%).",
      roleZeroNote:
        "Dans l'API Discord, 0 signifie noir pour les embeds et « aucune couleur » (par défaut) pour les rôles.",
      brandHeading: "Couleurs de marque Discord",
      roleHeading: "Les 20 couleurs de rôle Discord",
      swatchLabel: message.fr("{name} ({hex}, {int})", "name", "hex", "int"),
      swatchNames: {
        blurple: "Blurple",
        green: "Vert",
        yellow: "Jaune",
        fuchsia: "Fuchsia",
        red: "Rouge",
        white: "Blanc",
        dark: "Presque noir",
        teal: "Turquoise",
        blue: "Bleu",
        purple: "Violet",
        magenta: "Magenta",
        orange: "Orange",
        grey: "Gris clair",
        slate: "Ardoise",
        darkTeal: "Turquoise foncé",
        darkGreen: "Vert foncé",
        darkBlue: "Bleu foncé",
        darkPurple: "Violet foncé",
        darkMagenta: "Magenta foncé",
        darkYellow: "Or foncé",
        darkOrange: "Orange foncé",
        darkRed: "Rouge foncé",
        darkGrey: "Gris foncé",
        darkSlate: "Ardoise foncée",
      },
      previewHeading: "Aperçu thème et contraste",
      darkThemeLabel: "Thème sombre Discord (#313338)",
      lightThemeLabel: "Thème clair Discord (#FFFFFF)",
      roleNameLabel: "Exemple de nom de rôle",
      roleSampleName: "@Modérateur",
      embedSampleAuthor: "Votre bot",
      embedSampleTitle: "Annonce du serveur",
      embedSampleBody: "Aperçu de la barre d'embed et du contraste du nom de rôle.",
      contrastLabel: message.fr("Contraste : {ratio}:1", "ratio"),
      contrastPass: "AA valide (≥ 4,5:1)",
      contrastLargeOnly: "Grand texte seul (≥ 3:1)",
      contrastFail: "Contraste faible (< 3:1)",
      useInEmbedBuilder: "Utiliser dans le créateur d'embeds",
    },
    "discord-slash-command-builder": {
      editorHeading: "Commande",
      reset: "Recommencer",
      nameLabel: "Nom de la commande",
      nameHint: "1–32 car., minuscules a–z, 0–9, - ou _.",
      descriptionLabel: "Description",
      permissionsLabel: "Permissions membres par défaut",
      permissions: {
        everyone: "Tout le monde",
        manage_messages: "Gérer les messages",
        kick_members: "Expulser des membres",
        ban_members: "Bannir des membres",
        moderate_members: "Exclure temporairement",
        manage_channels: "Gérer les salons",
        manage_roles: "Gérer les rôles",
        manage_guild: "Gérer le serveur",
        administrator: "Administrateur",
      },
      contextsLabel: "Contextes d'interaction (facultatif)",
      contexts: {
        guild: "Serveurs (0)",
        botDm: "MP du bot (1)",
        privateChannel: "Salons privés (2)",
      },
      nsfwLabel: "Contenu sensible (NSFW)",
      optionsHeading: "Options et sous-commandes",
      optionsCount: message.fr("{used} / {limit} éléments", "used", "limit"),
      totalChars: message.fr(
        "{used, number} / {limit, number} caractères au total",
        "used",
        "limit",
      ),
      addOption: "Ajouter une option",
      addSubcommand: "Ajouter une sous-commande",
      addGroup: "Ajouter un groupe",
      removeNode: message.fr("Retirer l'élément {index}", "index"),
      optionNameLabel: "Nom",
      optionTypeLabel: "Type",
      optionTypes: {
        subcommand: "Sous-commande (1)",
        subcommand_group: "Groupe de sous-commandes (2)",
        string: "Texte / String (3)",
        integer: "Entier / Integer (4)",
        boolean: "Booléen (5)",
        user: "Membre / User (6)",
        channel: "Salon / Channel (7)",
        role: "Rôle (8)",
        mentionable: "Mentionnable (9)",
        number: "Décimal / Number (10)",
        attachment: "Pièce jointe (11)",
      },
      optionDescriptionLabel: "Description",
      requiredLabel: "Obligatoire",
      autocompleteLabel: "Autocomplétion",
      minValueLabel: "Valeur min",
      maxValueLabel: "Valeur max",
      minLengthLabel: "Longueur min",
      maxLengthLabel: "Longueur max",
      channelTypesLabel: "Types de salons",
      channelTypeNames: {
        0: "Texte (0)",
        2: "Vocal (2)",
        4: "Catégorie (4)",
        5: "Annonces (5)",
        10: "Fil d'annonces (10)",
        11: "Fil public (11)",
        12: "Fil privé (12)",
        13: "Conférence (13)",
        15: "Forum (15)",
        16: "Média (16)",
      },
      choicesLabel: "Choix",
      addChoice: "Ajouter un choix",
      removeChoice: message.fr("Retirer le choix {index}", "index"),
      choiceNameLabel: "Nom du choix",
      choiceValueLabel: "Valeur du choix",
      subcommandsLabel: "Sous-commandes",
      validationHeading: "Validation",
      validationOk: "Valide : respecte toutes les règles Discord CHAT_INPUT.",
      errors: {
        invalid_command_type: message.fr(
          "Le type de commande doit être 1 (CHAT_INPUT), reçu {type}.",
          "type",
        ),
        invalid_name: message.fr("Le nom doit contenir 1–32 minuscules, chiffres, '-' ou '_'."),
        invalid_description: message.fr("La description doit contenir 1–100 caractères non vides."),
        invalid_permissions: message.fr(
          "default_member_permissions doit être une chaîne d'entier bitfield.",
        ),
        invalid_contexts: message.fr("contexts doit contenir des valeurs uniques parmi 0, 1 ou 2."),
        too_many_options: message.fr("Au plus {limit} options ou sous-commandes ici.", "limit"),
        mixed_subcommands: message.fr(
          "Impossible de mélanger sous-commandes/groupes et options directes.",
        ),
        duplicate_option: message.fr("L'option ou sous-commande « {name} » est en double.", "name"),
        required_after_optional: message.fr(
          "L'option obligatoire « {name} » doit précéder les options facultatives.",
          "name",
        ),
        nested_group: message.fr(
          "Les groupes de sous-commandes ont au plus 1 niveau d'imbrication.",
        ),
        subcommand_in_subcommand: message.fr(
          "Une sous-commande ne peut pas contenir d'autre sous-commande ni de groupe.",
        ),
        option_in_group: message.fr(
          "Un groupe de sous-commandes ne peut contenir que des sous-commandes.",
        ),
        empty_group: message.fr("Un groupe de sous-commandes exige au moins 1 sous-commande."),
        unknown_option_type: message.fr("Type d'option inconnu « {type} ».", "type"),
        choices_unsupported: message.fr(
          "Les choix et l'autocomplétion ne s'appliquent qu'aux options texte, entier et décimal.",
        ),
        choices_autocomplete_conflict: message.fr(
          "Une option ne peut pas utiliser à la fois choix fixes et autocomplétion.",
        ),
        too_many_choices: message.fr("Au plus {limit} choix par option.", "limit"),
        invalid_choice_name: message.fr(
          "Le nom du choix doit contenir 1–{limit} caractères non vides.",
          "limit",
        ),
        invalid_choice_value: message.fr(
          "{limit, select, none {La valeur du choix est vide ou ne correspond pas au type de l'option.} other {La valeur du choix doit faire 1–{limit} caractères.}}",
          "limit",
        ),
        bounds_unsupported: message.fr(
          "Les bornes min/max ne s'appliquent pas à ce type d'option.",
        ),
        invalid_bound: message.fr("Borne min/max invalide ou hors limites Discord."),
        min_exceeds_max: message.fr("Le minimum ne peut pas dépasser le maximum."),
        channel_types_unsupported: message.fr(
          "channel_types s'applique uniquement aux options de salon.",
        ),
        invalid_channel_type: message.fr("channel_types doit contenir des codes entiers valides."),
        command_too_long: message.fr(
          "Le total de caractères (noms, descriptions et choix) dépasse {limit}.",
          "limit",
        ),
      },
      jsonHeading: "JSON PUT /applications/{id}/commands",
      jsonHint: "Tableau JSON attendu par l'endpoint de mise à jour globale Discord.",
      copyJson: "Copier le JSON",
      downloadJson: "Télécharger .json",
      curlHeading: "Exemple cURL",
      applicationIdLabel: "ID de l'application (facultatif)",
      copyCurl: "Copier cURL",
      importHeading: "Valider ou importer un JSON",
      importLabel: "Collez un objet commande ou un tableau PUT",
      importButton: "Valider et charger",
      imported: "JSON chargé dans l'éditeur.",
      importErrors: {
        invalid_json: "Ce texte n'est pas un JSON valide.",
        not_a_command: "Attendu : un objet commande ou un tableau non vide de commandes.",
      },
      openHeading: "L'utiliser dans un bot",
      openText:
        "Crée un déclencheur de commande slash (ou un par sous-commande) dans l'éditeur de votre bot.",
      openButton: "Ouvrir dans Disblock",
      droppedFieldsHeading: "Champs non conservés dans l'éditeur de blocs Disblock :",
      droppedFields: {
        contexts: "contexts (contextes d'interaction)",
        nsfw: "indicateur nsfw",
        autocomplete:
          "autocomplete: true (dans Disblock, une liste ou un déclencheur donne les suggestions)",
        default_member_permissions:
          "default_member_permissions personnalisé (sous-commandes ou multi-drapeaux)",
        channel_types: "types de fils (10, 11, 12)",
        root_description: "descriptions racine et de groupe (générées automatiquement)",
      },
      sample: {
        name: "warn",
        description: "Avertir un membre et enregistrer la raison",
        default_member_permissions: "2",
        options: [
          {
            name: "member",
            description: "Le membre à avertir",
            kind: "user",
            required: true,
          },
          {
            name: "reason",
            description: "Raison de l'avertissement",
            kind: "string",
            required: false,
            min_length: "3",
            max_length: "200",
            choices: [
              { name: "Spam ou flood", value: "spam" },
              { name: "Hors sujet", value: "off_topic" },
            ],
          },
        ],
      },
    },
  },
};
