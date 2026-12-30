import { message, type SourceCopy } from "../i18n/catalog.ts";

/**
 * The words a Discord message preview draws around the message itself. Small and
 * import-free, so the public tools and the editor share one preview without the app's copy.
 */
export interface DiscordMessageCopy {
  appBadge: string;
  webhookBadge: string;
  timestamp: string;
  thumbnailAlt: string;
  imageAlt: string;
  layoutImageAlt: string;
  buttonFallback: string;
  previewOnly: (label: string) => string;
  simulateClick: (customId: string) => string;
  simulateSelect: (customId: string) => string;
  selectToTrigger: string;
  selectPreviewOnly: string;
  selectOption: string;
  entityPlaceholders: Record<"user" | "role" | "mentionable" | "channel", string>;
  pollFallback: string;
  pollMultiple: string;
  pollSingle: string;
  modalFallback: string;
  fieldFallback: string;
  typeSample: string;
  userTypesHere: string;
  submitModal: (modalId: string) => string;
  submitUnnamedModal: string;
  spoiler: string;
  revealSpoiler: string;
  hideSpoiler: string;
}

export const DISCORD_MESSAGE_COPY: SourceCopy<DiscordMessageCopy> = {
  en: {
    appBadge: "App",
    webhookBadge: "Webhook",
    timestamp: "Today at 12:00",
    thumbnailAlt: "Embed thumbnail",
    imageAlt: "Embed image",
    layoutImageAlt: "Image",
    buttonFallback: "Button",
    previewOnly: message.en("{label}, preview only", "label"),
    simulateClick: message.en('Simulate click on button "{customId}"', "customId"),
    simulateSelect: message.en("Simulate select menu {customId}", "customId"),
    selectToTrigger: "Select an option to trigger handler…",
    selectPreviewOnly: "Select menu preview only",
    selectOption: "Select an option",
    entityPlaceholders: {
      user: "Select member(s)",
      role: "Select role(s)",
      mentionable: "Select member(s) or role(s)",
      channel: "Select channel(s)",
    },
    pollFallback: "Poll",
    pollMultiple: "Multiple choices allowed",
    pollSingle: "Single choice",
    modalFallback: "Modal",
    fieldFallback: "Field",
    typeSample: "Type sample input…",
    userTypesHere: "User types here…",
    submitModal: message.en("Submit modal ({modalId})", "modalId"),
    submitUnnamedModal: "Submit modal (modal)",
    spoiler: "Spoiler",
    revealSpoiler: "Click to reveal spoiler",
    hideSpoiler: "Click to hide spoiler",
  },
  fr: {
    appBadge: "Appli",
    webhookBadge: "Webhook",
    timestamp: "Aujourd'hui à 12:00",
    thumbnailAlt: "Miniature de l'embed",
    imageAlt: "Image de l'embed",
    layoutImageAlt: "Image",
    buttonFallback: "Bouton",
    previewOnly: message.fr("{label}, aperçu seulement", "label"),
    simulateClick: message.fr("Simuler un clic sur le bouton « {customId} »", "customId"),
    simulateSelect: message.fr("Simuler le menu {customId}", "customId"),
    selectToTrigger: "Choisissez une option pour lancer le déclencheur…",
    selectPreviewOnly: "Aperçu du menu seulement",
    selectOption: "Choisissez une option",
    entityPlaceholders: {
      user: "Choisissez un ou des membres",
      role: "Choisissez un ou des rôles",
      mentionable: "Choisissez des membres ou des rôles",
      channel: "Choisissez un ou des salons",
    },
    pollFallback: "Sondage",
    pollMultiple: "Plusieurs choix possibles",
    pollSingle: "Un seul choix",
    modalFallback: "Formulaire",
    fieldFallback: "Champ",
    typeSample: "Saisissez une réponse d'essai…",
    userTypesHere: "Le membre écrit ici…",
    submitModal: message.fr("Envoyer le formulaire ({modalId})", "modalId"),
    submitUnnamedModal: "Envoyer le formulaire (formulaire)",
    spoiler: "Spoiler",
    revealSpoiler: "Cliquez pour révéler le spoiler",
    hideSpoiler: "Cliquez pour masquer le spoiler",
  },
};
