import type { Locale } from "../i18n/locales.ts";
import { wordTable } from "../i18n/catalog.ts";

/**
 * The French of the texts new blocks start with. Definitions hold the English; names, IDs and
 * templates that are the same in both languages are left out.
 */
export const DEFAULT_TEXTS_FR: Readonly<Record<string, string>> = {
  "A celebration sticker": "Un autocollant de fête",
  "Are you sure?": "Vous confirmez ?",
  "Blocked words": "Mots bloqués",
  "Bookmark Message": "Garder ce message",
  Cancel: "Annuler",
  "Choose an option…": "Choisissez une option…",
  "Click me": "Cliquez ici",
  "Community Event": "Événement de la communauté",
  "Community Town Hall": "Assemblée de la communauté",
  Confirm: "Confirmer",
  Details: "Détails",
  "Discord Stage": "Conférence Discord",
  Discussion: "Discussion",
  "Done.": "C'est fait.",
  "Explain this step": "Expliquez cette étape",
  Field: "Champ",
  "Flow failed: {var:error}": "Le flux a échoué : {var:error}",
  Footer: "Pied de page",
  "Heads, Tails": "Pile, Face",
  "Hello {user}!": "Bonjour {user} !",
  "Inspect User": "Voir ce membre",
  List: "Liste",
  "Live Q&A": "Questions en direct",
  "Message text": "Texte du message",
  "My Community": "Ma communauté",
  "New Role": "Nouveau rôle",
  "New thread": "Nouveau fil",
  "New topic": "Nouveau sujet",
  "Open link": "Ouvrir le lien",
  "Option 1": "Option 1",
  "Option A": "Option A",
  "Pick from server…": "Choisissez dans le serveur…",
  "Please review the server rules.": "Merci de relire le règlement du serveur.",
  Preparation: "Préparation",
  "Reached this step": "Étape atteinte",
  Relay: "Relais",
  "Report for {user.name}": "Rapport pour {user.name}",
  "Run a subcommand": "Lancer une sous-commande",
  "Say hello": "Dire bonjour",
  "Send feedback": "Envoyer un avis",
  "Section text": "Texte de la section",
  "Some text": "Un texte",
  "Started by {user}": "Lancé par {user}",
  "This message will disappear.": "Ce message va disparaître.",
  Title: "Titre",
  "Update from {user}": "Nouvelle de {user}",
  "Updated Role": "Rôle modifié",
  "Updated message": "Message modifié",
  Value: "Valeur",
  "Welcome {user}!": "Bienvenue {user} !",
  "What should we do?": "Que fait-on ?",
  Yes: "Oui",
  "celebrate,party": "fête,bravo",
  "spam, scam": "spam, arnaque",
  "summary.txt": "resume.txt",
};

const DEFAULT_TEXTS = wordTable(
  "defaultTexts",
  "The text a new block starts with: an example the owner replaces. Keep `{placeholders}` and Discord markup.",
  DEFAULT_TEXTS_FR,
);

/** A new block's starting text in `locale`, from its English one. */
export function defaultText(text: string, locale: Locale): string {
  return DEFAULT_TEXTS(text, locale);
}
