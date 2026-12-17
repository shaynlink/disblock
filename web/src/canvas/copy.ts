/** The words of the canvas editor, and of what it finds wrong with a canvas. */
import type { Locale } from "../data/publicRoutes.ts";
import {
  type BotCanvas,
  type CanvasArgKind,
  type CanvasFont,
  MAX_CANVAS_ARGS,
  MAX_CANVAS_ELEMENTS,
  MAX_CANVAS_IMAGES,
  MAX_CANVAS_NAME_LENGTH,
  MAX_CANVAS_PATH_POINTS,
  MAX_CANVAS_SHADOWS,
  MAX_CANVAS_SIDE,
  MAX_CANVAS_TEXT_LENGTH,
  MIN_CANVAS_SIDE,
  type ShapeType,
} from "./canvas.ts";
import type { DrawingTool, Edge, Layering } from "./edit.ts";
import { type FormulaProblem, MAX_FORMULA_LENGTH } from "./formula.ts";
import type { PartId, SizePreset, TemplateId } from "./presets.ts";
import type { CanvasProblem, ElementProblem } from "./resolve.ts";

export interface CanvasCopy {
  /** The button of the block editor, and the title of this one. */
  title: string;
  open: string;
  back: string;
  nameLabel: string;
  switchLabel: string;
  newCanvas: string;
  duplicateCanvas: string;
  deleteCanvas: string;
  cancel: string;
  confirmDelete: (name: string, uses: number) => string;
  addToProgram: string;
  addToProgramHint: string;
  commandDescription: string;
  undo: string;
  redo: string;
  zoomIn: string;
  zoomOut: string;
  zoomFit: string;
  stage: string;

  gallery: { title: string; description: string; blank: string; or: string; full: string };
  templates: Record<TemplateId, string>;
  sizes: Record<SizePreset["id"], string>;
  customSize: string;

  toolsLabel: string;
  select: string;
  tools: Record<DrawingTool, string>;
  parts: Record<PartId, string>;
  partsLabel: string;
  newText: string;

  argsTitle: string;
  argsHint: string;
  addArg: string;
  argName: string;
  argKind: string;
  argSample: string;
  argDefault: string;
  argDefaultHint: string;
  removeArg: (name: string) => string;
  argKinds: Record<CanvasArgKind, string>;

  layersTitle: string;
  layersEmpty: string;
  show: string;
  hide: string;
  lock: string;
  unlock: string;
  renameLayer: string;
  shapes: Record<ShapeType, string>;
  layering: Record<Layering, string>;

  imageTitle: string;
  width: string;
  height: string;
  scaleContent: string;
  background: string;

  selected: (count: number) => string;
  alignLabel: string;
  edges: Record<Edge, string>;
  duplicate: string;
  remove: string;
  position: string;
  x: string;
  y: string;
  rotation: string;
  opacity: string;
  radius: string;
  useFormula: string;
  useNumber: string;
  formulaFor: (label: string) => string;
  result: (value: string) => string;
  insertArg: string;
  formulaHelp: string;
  formulaExamples: readonly { formula: string; meaning: string }[];

  text: string;
  textHint: string;
  font: string;
  fonts: Record<CanvasFont, string>;
  bold: string;
  size: string;
  aligns: { start: string; center: string; end: string };
  verticalAligns: { start: string; center: string; end: string };

  url: string;
  urlHint: string;
  fit: string;
  fits: { cover: string; contain: string };
  mask: string;
  masks: { rectangle: string; ellipse: string };

  arc: { start: string; sweep: string; thickness: string; rounded: string };
  closed: string;
  smooth: string;

  fill: string;
  paints: { none: string; solid: string; linear: string; radial: string };
  color: string;
  colorFrom: string;
  colorTo: string;
  angle: string;
  transparency: string;
  stroke: string;
  strokeWidth: string;
  shadow: string;
  shadowX: string;
  shadowY: string;
  blur: string;
  visibility: string;
  visibilityHint: string;
  visibilityLabel: string;

  problems: (count: number) => string;
  issueTag: string;
  issue: (canvas: string, problem: string) => string;
  backgroundName: string;
  canvasProblems: {
    name: string;
    size: string;
    tooManyArgs: string;
    tooManyElements: string;
    tooManyImages: string;
    tooManyShadows: string;
    argName: (name: string) => string;
    duplicateArg: (name: string) => string;
    defaultTooLong: (name: string) => string;
  };
  elementProblems: {
    formula: (source: string, problem: string) => string;
    color: (value: string) => string;
    image: (value: string) => string;
    textTooLong: string;
    path: string;
  };
  formulaProblem: (problem: FormulaProblem) => string;
}

const FONTS: Record<CanvasFont, string> = {
  inter: "Inter",
  bricolage_grotesque: "Bricolage Grotesque",
  instrument_sans: "Instrument Sans",
  jetbrains_mono: "JetBrains Mono",
};

export const CANVAS_COPY: Record<Locale, CanvasCopy> = {
  en: {
    title: "Image editor",
    open: "Images your bot draws",
    back: "Back to the blocks",
    nameLabel: "Name of the image",
    switchLabel: "Image being edited",
    newCanvas: "New image",
    duplicateCanvas: "Duplicate the image",
    deleteCanvas: "Delete the image",
    cancel: "Cancel",
    confirmDelete: (name, uses) =>
      uses === 0
        ? `Delete “${name}”?`
        : `Delete “${name}”? ${uses} block${uses === 1 ? " sends" : "s send"} it.`,
    addToProgram: "Add to my blocks",
    addToProgramHint: "Adds a command that sends this image",
    commandDescription: "Shows an image",
    undo: "Undo",
    redo: "Redo",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    zoomFit: "Fit to the window",
    stage: "Image",

    gallery: {
      title: "New image",
      description: "Start from scratch at the size you want, or from an example you can change.",
      blank: "Blank image",
      or: "Examples",
      full: "This bot has all the images it can have. Delete one to make another.",
    },
    templates: {
      blank: "Blank image",
      welcome: "Welcome",
      rank: "Rank with a progress bar",
      level: "Level up",
      goodbye: "Goodbye",
    },
    sizes: {
      banner: "Banner",
      rank: "Rank card",
      wide: "Widescreen",
      square: "Square",
      portrait: "Portrait",
      icon: "Icon",
    },
    customSize: "Custom size",

    toolsLabel: "Tools",
    select: "Select",
    tools: {
      text: "Text",
      image: "Picture",
      rectangle: "Rectangle",
      ellipse: "Ellipse",
      ring: "Ring",
      line: "Line",
      triangle: "Triangle",
      star: "Star",
      pencil: "Pencil",
    },
    parts: { bar: "Progress bar", gauge: "Progress ring", avatar: "Round avatar" },
    partsLabel: "Ready-made",
    newText: "Text",

    argsTitle: "Arguments",
    argsHint: "Values the block gives the image. Use them in texts as {name}, and in formulas.",
    addArg: "Add an argument",
    argName: "Name",
    argKind: "Type",
    argSample: "Test value",
    argDefault: "Default value",
    argDefaultHint:
      "Used when the block leaves the slot empty. Can be a variable like {user.name}.",
    removeArg: (name) => `Remove the argument ${name}`,
    argKinds: { text: "Text", number: "Number", image: "Picture", color: "Colour" },

    layersTitle: "Layers",
    layersEmpty: "Pick a tool, then draw on the image.",
    show: "Show",
    hide: "Hide from the image",
    lock: "Lock",
    unlock: "Unlock",
    renameLayer: "Name of the layer",
    shapes: {
      text: "Text",
      image: "Picture",
      rectangle: "Rectangle",
      ellipse: "Ellipse",
      arc: "Ring",
      path: "Drawing",
    },
    layering: {
      front: "Bring to front",
      forward: "Bring forward",
      backward: "Send backward",
      back: "Send to back",
    },

    imageTitle: "Image",
    width: "Width",
    height: "Height",
    scaleContent: "Resize the content too",
    background: "Background",

    selected: (count) => `${count} elements selected`,
    alignLabel: "Align",
    edges: {
      left: "Align left",
      center: "Centre horizontally",
      right: "Align right",
      top: "Align top",
      middle: "Centre vertically",
      bottom: "Align bottom",
    },
    duplicate: "Duplicate",
    remove: "Delete",
    position: "Position and size",
    x: "X",
    y: "Y",
    rotation: "Rotation",
    opacity: "Opacity",
    radius: "Rounded corners",
    useFormula: "Calculate with a formula",
    useNumber: "Back to a fixed number",
    formulaFor: (label) => `${label}: formula`,
    result: (value) => `= ${value}`,
    insertArg: "Insert an argument",
    formulaHelp: "Formulas",
    formulaExamples: [
      { formula: "400 * progress(xp, goal)", meaning: "a bar 400 px wide when full" },
      { formula: "360 * progress(xp, goal)", meaning: "a full ring at 100%" },
      { formula: "round(100 * xp / goal)", meaning: "a percentage" },
      { formula: "level >= 10 ? 1 : 0", meaning: "1 from level 10, otherwise 0" },
      { formula: "min  max  clamp  round  floor  ceil  abs", meaning: "functions on numbers" },
      { formula: "upper(name)  lower(name)  length(name)", meaning: "functions on texts" },
    ],

    text: "Text",
    textHint: "{name} shows an argument, {round(100 * xp / goal)} the result of a calculation.",
    font: "Font",
    fonts: FONTS,
    bold: "Bold",
    size: "Size",
    aligns: { start: "Left", center: "Centre", end: "Right" },
    verticalAligns: { start: "Top", center: "Middle", end: "Bottom" },

    url: "Address of the picture",
    urlHint:
      "An image of your Cloud, an https:// link to a PNG, JPEG, GIF or WebP file, or a picture argument.",
    fit: "Fit",
    fits: { cover: "Fill", contain: "Show whole" },
    mask: "Cut-out",
    masks: { rectangle: "Rectangle", ellipse: "Circle" },

    arc: { start: "Start", sweep: "Length", thickness: "Thickness", rounded: "Rounded ends" },
    closed: "Closed shape",
    smooth: "Curves",

    fill: "Fill",
    paints: { none: "None", solid: "Colour", linear: "Gradient", radial: "Radial" },
    color: "Colour",
    colorFrom: "From",
    colorTo: "To",
    angle: "Angle",
    transparency: "Opacity of the colour",
    stroke: "Border",
    strokeWidth: "Thickness",
    shadow: "Shadow",
    shadowX: "Right",
    shadowY: "Down",
    blur: "Blur",
    visibility: "Only show if…",
    visibilityHint: "For example level >= 10, or role == 'vip'.",
    visibilityLabel: "Condition to show it",

    problems: (count) => `${count} problem${count === 1 ? "" : "s"}`,
    issueTag: "Image",
    issue: (canvas, problem) => `Image “${canvas}”: ${problem}`,
    backgroundName: "Background",
    canvasProblems: {
      name: `Give the image a name of ${MAX_CANVAS_NAME_LENGTH} characters at most.`,
      size: `Each side must be between ${MIN_CANVAS_SIDE} and ${MAX_CANVAS_SIDE} pixels.`,
      tooManyArgs: `An image can take at most ${MAX_CANVAS_ARGS} arguments.`,
      tooManyElements: `An image can have at most ${MAX_CANVAS_ELEMENTS} elements.`,
      tooManyImages: `An image can show at most ${MAX_CANVAS_IMAGES} pictures.`,
      tooManyShadows: `At most ${MAX_CANVAS_SHADOWS} elements can have a shadow.`,
      argName: (name) =>
        name
          ? `“${name}” cannot name an argument: use letters, digits and _.`
          : "An argument has no name.",
      duplicateArg: (name) => `Two arguments are named “${name}”.`,
      defaultTooLong: (name) => `The default value of “${name}” is too long.`,
    },
    elementProblems: {
      formula: (source, problem) => `in “${source}”, ${problem}`,
      color: (value) => `“${value}” is not a colour such as #5865F2.`,
      image: (value) =>
        `“${value}” is neither an address starting with https:// nor an image of your Cloud.`,
      textTooLong: `its text is longer than ${MAX_CANVAS_TEXT_LENGTH} characters.`,
      path: `a drawing has between 2 and ${MAX_CANVAS_PATH_POINTS} points.`,
    },
    formulaProblem: (problem) => {
      switch (problem.kind) {
        case "empty":
          return "the formula is empty.";
        case "tooLong":
          return `the formula is longer than ${MAX_FORMULA_LENGTH} characters.`;
        case "tooDeep":
          return "there are too many nested parentheses.";
        case "unexpected":
          return `“${problem.what}” is not expected here.`;
        case "unexpectedEnd":
          return "the formula stops too early.";
        case "unknownName":
          return `“${problem.what}” is not an argument of this image.`;
        case "unknownFunction":
          return `“${problem.what}” is not a function.`;
        case "wrongArity":
          return `“${problem.what}” does not take ${problem.count} value${problem.count === 1 ? "" : "s"}.`;
      }
    },
  },
  fr: {
    title: "Éditeur d'images",
    open: "Images dessinées par votre bot",
    back: "Retour aux blocs",
    nameLabel: "Nom de l'image",
    switchLabel: "Image en cours",
    newCanvas: "Nouvelle image",
    duplicateCanvas: "Dupliquer l'image",
    deleteCanvas: "Supprimer l'image",
    cancel: "Annuler",
    confirmDelete: (name, uses) =>
      uses === 0
        ? `Supprimer « ${name} » ?`
        : `Supprimer « ${name} » ? ${uses} bloc${uses === 1 ? " l'envoie" : "s l'envoient"}.`,
    addToProgram: "Ajouter à mes blocs",
    addToProgramHint: "Ajoute une commande qui envoie cette image",
    commandDescription: "Affiche une image",
    undo: "Annuler",
    redo: "Rétablir",
    zoomIn: "Zoomer",
    zoomOut: "Dézoomer",
    zoomFit: "Ajuster à la fenêtre",
    stage: "Image",

    gallery: {
      title: "Nouvelle image",
      description:
        "Partez de zéro à la taille de votre choix, ou d'un exemple que vous pourrez modifier.",
      blank: "Image vide",
      or: "Exemples",
      full: "Ce bot a toutes les images qu'il peut avoir. Supprimez-en une pour en créer une autre.",
    },
    templates: {
      blank: "Image vide",
      welcome: "Bienvenue",
      rank: "Niveau avec barre de progression",
      level: "Niveau gagné",
      goodbye: "Au revoir",
    },
    sizes: {
      banner: "Bannière",
      rank: "Carte de niveau",
      wide: "Écran large",
      square: "Carré",
      portrait: "Portrait",
      icon: "Icône",
    },
    customSize: "Taille libre",

    toolsLabel: "Outils",
    select: "Sélectionner",
    tools: {
      text: "Texte",
      image: "Photo",
      rectangle: "Rectangle",
      ellipse: "Ellipse",
      ring: "Anneau",
      line: "Ligne",
      triangle: "Triangle",
      star: "Étoile",
      pencil: "Crayon",
    },
    parts: { bar: "Barre de progression", gauge: "Anneau de progression", avatar: "Avatar rond" },
    partsLabel: "Prêt à l'emploi",
    newText: "Texte",

    argsTitle: "Arguments",
    argsHint:
      "Les valeurs que le bloc donne à l'image. Utilisez-les dans les textes avec {nom}, et dans les formules.",
    addArg: "Ajouter un argument",
    argName: "Nom",
    argKind: "Type",
    argSample: "Valeur de test",
    argDefault: "Valeur par défaut",
    argDefaultHint:
      "Utilisée quand le bloc laisse l'emplacement vide. Peut être une variable comme {user.name}.",
    removeArg: (name) => `Retirer l'argument ${name}`,
    argKinds: { text: "Texte", number: "Nombre", image: "Photo", color: "Couleur" },

    layersTitle: "Calques",
    layersEmpty: "Choisissez un outil, puis dessinez sur l'image.",
    show: "Afficher",
    hide: "Masquer de l'image",
    lock: "Verrouiller",
    unlock: "Déverrouiller",
    renameLayer: "Nom du calque",
    shapes: {
      text: "Texte",
      image: "Photo",
      rectangle: "Rectangle",
      ellipse: "Ellipse",
      arc: "Anneau",
      path: "Dessin",
    },
    layering: {
      front: "Mettre au premier plan",
      forward: "Avancer",
      backward: "Reculer",
      back: "Mettre à l'arrière-plan",
    },

    imageTitle: "Image",
    width: "Largeur",
    height: "Hauteur",
    scaleContent: "Redimensionner aussi le contenu",
    background: "Fond",

    selected: (count) => `${count} éléments sélectionnés`,
    alignLabel: "Aligner",
    edges: {
      left: "Aligner à gauche",
      center: "Centrer horizontalement",
      right: "Aligner à droite",
      top: "Aligner en haut",
      middle: "Centrer verticalement",
      bottom: "Aligner en bas",
    },
    duplicate: "Dupliquer",
    remove: "Supprimer",
    position: "Position et taille",
    x: "X",
    y: "Y",
    rotation: "Rotation",
    opacity: "Opacité",
    radius: "Coins arrondis",
    useFormula: "Calculer avec une formule",
    useNumber: "Revenir à un nombre fixe",
    formulaFor: (label) => `${label} : formule`,
    result: (value) => `= ${value}`,
    insertArg: "Insérer un argument",
    formulaHelp: "Formules",
    formulaExamples: [
      { formula: "400 * progress(xp, goal)", meaning: "une barre de 400 px quand elle est pleine" },
      { formula: "360 * progress(xp, goal)", meaning: "un anneau complet à 100 %" },
      { formula: "round(100 * xp / goal)", meaning: "un pourcentage" },
      { formula: "level >= 10 ? 1 : 0", meaning: "1 à partir du niveau 10, sinon 0" },
      {
        formula: "min  max  clamp  round  floor  ceil  abs",
        meaning: "fonctions sur les nombres",
      },
      { formula: "upper(name)  lower(name)  length(name)", meaning: "fonctions sur les textes" },
    ],

    text: "Texte",
    textHint: "{name} affiche un argument, {round(100 * xp / goal)} le résultat d'un calcul.",
    font: "Police",
    fonts: FONTS,
    bold: "Gras",
    size: "Taille",
    aligns: { start: "Gauche", center: "Centre", end: "Droite" },
    verticalAligns: { start: "Haut", center: "Milieu", end: "Bas" },

    url: "Adresse de la photo",
    urlHint:
      "Une image de votre Cloud, un lien https:// vers un fichier PNG, JPEG, GIF ou WebP, ou un argument photo.",
    fit: "Cadrage",
    fits: { cover: "Remplir", contain: "Montrer en entier" },
    mask: "Découpe",
    masks: { rectangle: "Rectangle", ellipse: "Cercle" },

    arc: { start: "Début", sweep: "Longueur", thickness: "Épaisseur", rounded: "Bouts arrondis" },
    closed: "Forme fermée",
    smooth: "Courbes",

    fill: "Remplissage",
    paints: { none: "Aucun", solid: "Couleur", linear: "Dégradé", radial: "Radial" },
    color: "Couleur",
    colorFrom: "De",
    colorTo: "À",
    angle: "Angle",
    transparency: "Opacité de la couleur",
    stroke: "Contour",
    strokeWidth: "Épaisseur",
    shadow: "Ombre",
    shadowX: "À droite",
    shadowY: "En bas",
    blur: "Flou",
    visibility: "Afficher seulement si…",
    visibilityHint: "Par exemple level >= 10, ou role == 'vip'.",
    visibilityLabel: "Condition d'affichage",

    problems: (count) => `${count} problème${count === 1 ? "" : "s"}`,
    issueTag: "Image",
    issue: (canvas, problem) => `Image « ${canvas} » : ${problem}`,
    backgroundName: "Fond",
    canvasProblems: {
      name: `Donnez à l'image un nom de ${MAX_CANVAS_NAME_LENGTH} caractères au plus.`,
      size: `Chaque côté doit faire entre ${MIN_CANVAS_SIDE} et ${MAX_CANVAS_SIDE} pixels.`,
      tooManyArgs: `Une image reçoit au plus ${MAX_CANVAS_ARGS} arguments.`,
      tooManyElements: `Une image contient au plus ${MAX_CANVAS_ELEMENTS} éléments.`,
      tooManyImages: `Une image montre au plus ${MAX_CANVAS_IMAGES} photos.`,
      tooManyShadows: `Au plus ${MAX_CANVAS_SHADOWS} éléments peuvent avoir une ombre.`,
      argName: (name) =>
        name
          ? `« ${name} » ne peut pas nommer un argument : utilisez des lettres sans accent, des chiffres et _.`
          : "Un argument n'a pas de nom.",
      duplicateArg: (name) => `Deux arguments s'appellent « ${name} ».`,
      defaultTooLong: (name) => `La valeur par défaut de « ${name} » est trop longue.`,
    },
    elementProblems: {
      formula: (source, problem) => `dans « ${source} », ${problem}`,
      color: (value) => `« ${value} » n'est pas une couleur comme #5865F2.`,
      image: (value) =>
        `« ${value} » n'est ni une adresse qui commence par https://, ni une image de votre Cloud.`,
      textTooLong: `son texte dépasse ${MAX_CANVAS_TEXT_LENGTH} caractères.`,
      path: `un dessin a entre 2 et ${MAX_CANVAS_PATH_POINTS} points.`,
    },
    formulaProblem: (problem) => {
      switch (problem.kind) {
        case "empty":
          return "la formule est vide.";
        case "tooLong":
          return `la formule dépasse ${MAX_FORMULA_LENGTH} caractères.`;
        case "tooDeep":
          return "trop de parenthèses sont imbriquées.";
        case "unexpected":
          return `« ${problem.what} » n'est pas attendu ici.`;
        case "unexpectedEnd":
          return "la formule s'arrête trop tôt.";
        case "unknownName":
          return `« ${problem.what} » n'est pas un argument de cette image.`;
        case "unknownFunction":
          return `« ${problem.what} » n'est pas une fonction.`;
        case "wrongArity":
          return `« ${problem.what} » ne prend pas ${problem.count} valeur${problem.count === 1 ? "" : "s"}.`;
      }
    },
  },
};

export function elementProblemText(problem: ElementProblem, copy: CanvasCopy): string {
  switch (problem.kind) {
    case "formula":
      return copy.elementProblems.formula(problem.source, copy.formulaProblem(problem.problem));
    case "color":
    case "image":
      return copy.elementProblems[problem.kind](problem.value);
    case "textTooLong":
    case "path":
      return copy.elementProblems[problem.kind];
  }
}

/** The name of an element's layer: the one it was given, or what it shows. */
export function layerName(element: BotCanvas["elements"][number], copy: CanvasCopy): string {
  const { name, shape } = element;
  return name || (shape.type === "text" && shape.text.trim()) || copy.shapes[shape.type];
}

export function canvasProblemText(
  problem: CanvasProblem,
  canvas: BotCanvas,
  copy: CanvasCopy,
): string {
  switch (problem.kind) {
    case "element": {
      const element = canvas.elements.find(({ id }) => id === problem.elementId);
      const name = element ? layerName(element, copy) : copy.backgroundName;
      return `${name}: ${elementProblemText(problem.problem, copy)}`;
    }
    case "argName":
    case "duplicateArg":
    case "defaultTooLong":
      return copy.canvasProblems[problem.kind](problem.name);
    default:
      return copy.canvasProblems[problem.kind];
  }
}
