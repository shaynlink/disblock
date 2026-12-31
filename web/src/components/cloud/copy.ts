import { message, type SourceCopy, translated } from "../../i18n/catalog.ts";
import type { Locale } from "../../i18n/locales.ts";
import type { ImportProblem } from "../../lib/mediaImport.ts";

export interface CloudCopy {
  title: string;
  description: string;
  import: string;
  importing: (done: number, total: number) => string;
  dropHint: string;
  search: string;
  noMatch: (query: string) => string;
  emptyTitle: string;
  emptyText: string;
  more: string;
  usage: (used: string, quota: string) => string;
  files: (count: string, quota: string) => string;
  usageLabel: string;
  quotaNote: string;
  upgrade: string;
  couldNotLoad: string;
  retry: string;
  failed: (name: string, reason: string) => string;
  problems: Record<ImportProblem, string>;
  rename: (name: string) => string;
  renameTitle: string;
  nameLabel: string;
  save: string;
  cancel: string;
  delete: (name: string) => string;
  deleteTitle: string;
  deleteText: (name: string) => string;
  checkingUses: string;
  notUsed: string;
  usedLive: string;
  usedDraft: string;
  confirmDelete: string;
  choose: string;
  chooseTitle: string;
  remove: string;
  missing: string;
  pick: (name: string) => string;
  fieldHint: string;
  fieldLabel: string;
}

export const CLOUD_COPY: SourceCopy<CloudCopy> = {
  en: {
    title: "Cloud",
    description: "The images this bot shows. Import them once, then pick them in its messages.",
    import: "Import images",
    importing: message.en("Importing {done} of {total}…", "done", "total"),
    dropHint: "Or drop them here. They are reduced to 2048 pixels and stay private to you.",
    search: "Search for an image",
    noMatch: message.en("No image is named “{query}”.", "query"),
    emptyTitle: "No image yet",
    emptyText: "Import a logo, a banner or a photo: it can then be picked in your blocks.",
    more: "Show more",
    usage: message.en("{used} of {quota}", "used", "quota"),
    files: message.en("{count} of {quota} images", "count", "quota"),
    usageLabel: "Space used",
    quotaNote: "The space depends on this bot's plan.",
    upgrade: "See plans",
    couldNotLoad: "Your images could not be loaded.",
    retry: "Try again",
    failed: message.en("{name}: {reason}", "name", "reason"),
    problems: {
      notAnImage: "this file is not an image that can be used. SVG files are not accepted.",
      tooHeavy: "this file is heavier than 50 MB.",
      encoding: "your browser could not prepare this image.",
      upload: "the upload did not finish. Try again.",
      full: "this bot's Cloud is full. Delete images, or upgrade the bot.",
    },
    rename: message.en("Rename {name}", "name"),
    renameTitle: "Rename the image",
    nameLabel: "Name",
    save: "Save",
    cancel: "Cancel",
    delete: message.en("Delete {name}", "name"),
    deleteTitle: "Delete this image?",
    deleteText: message.en("“{name}” will be deleted for good.", "name"),
    checkingUses: "Checking whether the bot shows it…",
    notUsed: "The bot does not show it.",
    usedLive: "The bot shows it now. Its messages will be sent without it.",
    usedDraft: "Blocks in the editor show it. Choose another image for them before you deploy.",
    confirmDelete: "Delete",
    choose: "Choose from my Cloud",
    chooseTitle: "Choose an image",
    remove: "Remove the image",
    missing: "Missing image",
    pick: message.en("Use {name}", "name"),
    fieldHint: "Or type an address starting with https://.",
    fieldLabel: "Image address",
  },
  fr: {
    title: "Cloud",
    description:
      "Les images que ce bot montre. Importez-les une fois, puis choisissez-les dans ses messages.",
    import: "Importer des images",
    importing: message.fr("Import de {done} sur {total}…", "done", "total"),
    dropHint: "Ou déposez-les ici. Elles sont réduites à 2048 pixels et restent privées.",
    search: "Rechercher une image",
    noMatch: message.fr("Aucune image ne s'appelle « {query} ».", "query"),
    emptyTitle: "Pas encore d'image",
    emptyText: "Importez un logo, une bannière ou une photo : vos blocs pourront l'utiliser.",
    more: "Afficher plus",
    usage: message.fr("{used} sur {quota}", "used", "quota"),
    files: message.fr("{count} images sur {quota}", "count", "quota"),
    usageLabel: "Espace utilisé",
    quotaNote: "L'espace dépend de l'offre de ce bot.",
    upgrade: "Voir les offres",
    couldNotLoad: "Vos images n'ont pas pu être chargées.",
    retry: "Réessayer",
    failed: message.fr("{name} : {reason}", "name", "reason"),
    problems: {
      notAnImage: "ce fichier n'est pas une image utilisable. Les fichiers SVG sont refusés.",
      tooHeavy: "ce fichier pèse plus de 50 Mo.",
      encoding: "votre navigateur n'a pas pu préparer cette image.",
      upload: "l'envoi n'a pas abouti. Réessayez.",
      full: "le Cloud de ce bot est plein. Supprimez des images ou améliorez l'offre du bot.",
    },
    rename: message.fr("Renommer {name}", "name"),
    renameTitle: "Renommer l'image",
    nameLabel: "Nom",
    save: "Enregistrer",
    cancel: "Annuler",
    delete: message.fr("Supprimer {name}", "name"),
    deleteTitle: "Supprimer cette image ?",
    deleteText: message.fr("« {name} » sera supprimée définitivement.", "name"),
    checkingUses: "Vérification : le bot la montre-t-il ?",
    notUsed: "Le bot ne la montre pas.",
    usedLive: "Le bot la montre actuellement. Ses messages partiront sans elle.",
    usedDraft:
      "Des blocs de l'éditeur la montrent. Choisissez-leur une autre image avant de déployer.",
    confirmDelete: "Supprimer",
    choose: "Choisir dans mon Cloud",
    chooseTitle: "Choisir une image",
    remove: "Retirer l'image",
    missing: "Image introuvable",
    pick: message.fr("Utiliser {name}", "name"),
    fieldHint: "Ou tapez une adresse qui commence par https://.",
    fieldLabel: "Adresse de l'image",
  },
};

export function cloudCopy(locale: Locale): CloudCopy {
  return translated(CLOUD_COPY, "cloud", locale);
}
