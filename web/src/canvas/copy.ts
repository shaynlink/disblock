/** The words of the canvas editor, and of what it finds wrong with a canvas. */
import { filled, message, type SourceCopy } from "../i18n/catalog.ts";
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
  /** What a size costs, from {@link extraCanvasUnits}. */
  includedSize: string;
  extraUnits: (units: number) => string;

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
    argNameMissing: string;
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
  /** `kind` is a `FormulaProblem`'s; `what` and `count` are empty and 0 when it has none. */
  formulaProblem: (kind: string, what: string, count: number, max: number) => string;
}

const FONTS: Record<CanvasFont, string> = {
  inter: "Inter",
  bricolage_grotesque: "Bricolage Grotesque",
  instrument_sans: "Instrument Sans",
  jetbrains_mono: "JetBrains Mono",
};

export const CANVAS_COPY: SourceCopy<CanvasCopy> = {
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
    confirmDelete: message.en(
      "Delete “{name}”?{uses, plural, =0 {} one { # block sends it.} other { # blocks send it.}}",
      "name",
      "uses",
    ),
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
    includedSize: "This size adds nothing to the 1 DCU of a run.",
    extraUnits: message.en("Each run that draws this image costs {units} DCU more.", "units"),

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
    removeArg: message.en("Remove the argument {name}", "name"),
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

    selected: message.en("{count} elements selected", "count"),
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
    formulaFor: message.en("{label}: formula", "label"),
    result: message.en("= {value}", "value"),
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
      "An https:// link to a PNG, JPEG, GIF or WebP file, or a picture argument. An image of your Cloud works too.",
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

    problems: message.en("{count, plural, one {# problem} other {# problems}}", "count"),
    issueTag: "Image",
    issue: message.en("Image “{canvas}”: {problem}", "canvas", "problem"),
    backgroundName: "Background",
    canvasProblems: {
      name: filled.en("Give the image a name of {maxCanvasNameLength} characters at most.", {
        maxCanvasNameLength: MAX_CANVAS_NAME_LENGTH,
      }),
      size: filled.en("Each side must be between {minCanvasSide} and {maxCanvasSide} pixels.", {
        minCanvasSide: MIN_CANVAS_SIDE,
        maxCanvasSide: MAX_CANVAS_SIDE,
      }),
      tooManyArgs: filled.en("An image can take at most {maxCanvasArgs} arguments.", {
        maxCanvasArgs: MAX_CANVAS_ARGS,
      }),
      tooManyElements: filled.en("An image can have at most {maxCanvasElements} elements.", {
        maxCanvasElements: MAX_CANVAS_ELEMENTS,
      }),
      tooManyImages: filled.en("An image can show at most {maxCanvasImages} pictures.", {
        maxCanvasImages: MAX_CANVAS_IMAGES,
      }),
      tooManyShadows: filled.en("At most {maxCanvasShadows} elements can have a shadow.", {
        maxCanvasShadows: MAX_CANVAS_SHADOWS,
      }),
      argName: message.en("“{name}” cannot name an argument: use letters, digits and _.", "name"),
      argNameMissing: "An argument has no name.",
      duplicateArg: message.en("Two arguments are named “{name}”.", "name"),
      defaultTooLong: message.en("The default value of “{name}” is too long.", "name"),
    },
    elementProblems: {
      formula: message.en("in “{source}”, {problem}", "source", "problem"),
      color: message.en("“{value}” is not a colour such as #5865F2.", "value"),
      image: message.en(
        "“{value}” is neither an address starting with https:// nor an image of your Cloud.",
        "value",
      ),
      textTooLong: filled.en("its text is longer than {maxCanvasTextLength} characters.", {
        maxCanvasTextLength: MAX_CANVAS_TEXT_LENGTH,
      }),
      path: filled.en("a drawing has between 2 and {maxCanvasPathPoints} points.", {
        maxCanvasPathPoints: MAX_CANVAS_PATH_POINTS,
      }),
    },
    formulaProblem: message.en(
      "{kind, select, empty {the formula is empty.} tooLong {the formula is longer than {max} characters.} tooDeep {there are too many nested parentheses.} unexpected {“{what}” is not expected here.} unexpectedEnd {the formula stops too early.} unknownName {“{what}” is not an argument of this image.} unknownFunction {“{what}” is not a function.} other {“{what}” does not take {count, plural, one {# value} other {# values}}.}}",
      "kind",
      "what",
      "count",
      "max",
    ),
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
    confirmDelete: message.fr(
      "Supprimer « {name} » ?{uses, plural, =0 {} =1 { # bloc l'envoie.} other { # blocs l'envoient.}}",
      "name",
      "uses",
    ),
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
    includedSize: "Cette taille n'ajoute rien au DCU d'une exécution.",
    extraUnits: message.fr(
      "Chaque exécution qui dessine cette image coûte {units} DCU de plus.",
      "units",
    ),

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
    removeArg: message.fr("Retirer l'argument {name}", "name"),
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

    selected: message.fr("{count} éléments sélectionnés", "count"),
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
    formulaFor: message.fr("{label} : formule", "label"),
    result: message.fr("= {value}", "value"),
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
      "Un lien https:// vers un fichier PNG, JPEG, GIF ou WebP, ou un argument photo. Une image de votre Cloud convient aussi.",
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

    problems: message.fr("{count, plural, =1 {# problème} other {# problèmes}}", "count"),
    issueTag: "Image",
    issue: message.fr("Image « {canvas} » : {problem}", "canvas", "problem"),
    backgroundName: "Fond",
    canvasProblems: {
      name: filled.fr("Donnez à l'image un nom de {maxCanvasNameLength} caractères au plus.", {
        maxCanvasNameLength: MAX_CANVAS_NAME_LENGTH,
      }),
      size: filled.fr("Chaque côté doit faire entre {minCanvasSide} et {maxCanvasSide} pixels.", {
        minCanvasSide: MIN_CANVAS_SIDE,
        maxCanvasSide: MAX_CANVAS_SIDE,
      }),
      tooManyArgs: filled.fr("Une image reçoit au plus {maxCanvasArgs} arguments.", {
        maxCanvasArgs: MAX_CANVAS_ARGS,
      }),
      tooManyElements: filled.fr("Une image contient au plus {maxCanvasElements} éléments.", {
        maxCanvasElements: MAX_CANVAS_ELEMENTS,
      }),
      tooManyImages: filled.fr("Une image montre au plus {maxCanvasImages} photos.", {
        maxCanvasImages: MAX_CANVAS_IMAGES,
      }),
      tooManyShadows: filled.fr("Au plus {maxCanvasShadows} éléments peuvent avoir une ombre.", {
        maxCanvasShadows: MAX_CANVAS_SHADOWS,
      }),
      argName: message.fr(
        "« {name} » ne peut pas nommer un argument : utilisez des lettres sans accent, des chiffres et _.",
        "name",
      ),
      argNameMissing: "Un argument n'a pas de nom.",
      duplicateArg: message.fr("Deux arguments s'appellent « {name} ».", "name"),
      defaultTooLong: message.fr("La valeur par défaut de « {name} » est trop longue.", "name"),
    },
    elementProblems: {
      formula: message.fr("dans « {source} », {problem}", "source", "problem"),
      color: message.fr("« {value} » n'est pas une couleur comme #5865F2.", "value"),
      image: message.fr(
        "« {value} » n'est ni une adresse qui commence par https://, ni une image de votre Cloud.",
        "value",
      ),
      textTooLong: filled.fr("son texte dépasse {maxCanvasTextLength} caractères.", {
        maxCanvasTextLength: MAX_CANVAS_TEXT_LENGTH,
      }),
      path: filled.fr("un dessin a entre 2 et {maxCanvasPathPoints} points.", {
        maxCanvasPathPoints: MAX_CANVAS_PATH_POINTS,
      }),
    },
    formulaProblem: message.fr(
      "{kind, select, empty {la formule est vide.} tooLong {la formule dépasse {max} caractères.} tooDeep {trop de parenthèses sont imbriquées.} unexpected {« {what} » n'est pas attendu ici.} unexpectedEnd {la formule s'arrête trop tôt.} unknownName {« {what} » n'est pas un argument de cette image.} unknownFunction {« {what} » n'est pas une fonction.} other {« {what} » ne prend pas {count, plural, =1 {# valeur} other {# valeurs}}.}}",
      "kind",
      "what",
      "count",
      "max",
    ),
  },
};

/** What is wrong with a formula, in the copy's language. */
export function formulaProblemText(problem: FormulaProblem, copy: CanvasCopy): string {
  return copy.formulaProblem(
    problem.kind,
    "what" in problem ? problem.what : "",
    "count" in problem ? problem.count : 0,
    MAX_FORMULA_LENGTH,
  );
}

export function elementProblemText(problem: ElementProblem, copy: CanvasCopy): string {
  switch (problem.kind) {
    case "formula":
      return copy.elementProblems.formula(
        problem.source,
        formulaProblemText(problem.problem, copy),
      );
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
      return problem.name
        ? copy.canvasProblems.argName(problem.name)
        : copy.canvasProblems.argNameMissing;
    case "duplicateArg":
    case "defaultTooLong":
      return copy.canvasProblems[problem.kind](problem.name);
    default:
      return copy.canvasProblems[problem.kind];
  }
}
