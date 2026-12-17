/** What a new canvas can start from: sizes, whole images, and ready-made parts. */
import type { Locale } from "../data/publicRoutes.ts";
import {
  type BotCanvas,
  type CanvasArg,
  type CanvasArgKind,
  type CanvasElement,
  newId,
  type Paint,
} from "./canvas.ts";
import { type Frame, makeElement } from "./edit.ts";

export interface SizePreset {
  id: "banner" | "rank" | "wide" | "square" | "portrait" | "icon";
  width: number;
  height: number;
}

export const SIZE_PRESETS: readonly SizePreset[] = [
  { id: "banner", width: 1024, height: 400 },
  { id: "rank", width: 934, height: 282 },
  { id: "wide", width: 1280, height: 720 },
  { id: "square", width: 1080, height: 1080 },
  { id: "portrait", width: 1080, height: 1350 },
  { id: "icon", width: 512, height: 512 },
];

const SAMPLE_AVATAR = "https://cdn.discordapp.com/embed/avatars/0.png";

function argument(
  name: string,
  kind: CanvasArgKind,
  values: Partial<Pick<CanvasArg, "default" | "sample">>,
): CanvasArg {
  return { id: newId(), name, kind, default: "", sample: values.default ?? "", ...values };
}

function solid(color: string): Paint {
  return { type: "solid", color };
}

function label(
  text: string,
  frame: Frame,
  size: number,
  look: {
    color?: string;
    bold?: boolean;
    align?: "start" | "center" | "end";
    font?: "inter" | "bricolage_grotesque" | "jetbrains_mono";
  } = {},
): CanvasElement {
  return makeElement({
    ...frame,
    fill: solid(look.color ?? "#FFFFFF"),
    shape: {
      type: "text",
      text,
      font: look.font ?? "inter",
      bold: look.bold ?? false,
      size,
      align: look.align ?? "start",
      vertical_align: "center",
    },
  });
}

function avatar(frame: Frame, border: string): CanvasElement {
  return makeElement({
    ...frame,
    stroke: { color: border, width: 8 },
    shape: { type: "image", url: "{avatar}", fit: "cover", mask: "ellipse", radius: 0 },
  });
}

const NAME = () => argument("name", "text", { default: "{user.name}", sample: "Ada" });
const AVATAR = () =>
  argument("avatar", "image", { default: "{user.avatar}", sample: SAMPLE_AVATAR });

export type TemplateId = "blank" | "welcome" | "rank" | "level" | "goodbye";
export const CANVAS_TEMPLATES: readonly TemplateId[] = [
  "blank",
  "welcome",
  "rank",
  "level",
  "goodbye",
];

const WORDS: Record<
  Locale,
  Record<TemplateId, string> & {
    welcomeTitle: string;
    goodbyeTitle: string;
    levelText: string;
    levelUp: string;
    xp: string;
  }
> = {
  en: {
    blank: "Image",
    welcome: "Welcome",
    rank: "Rank",
    level: "Level up",
    goodbye: "Goodbye",
    welcomeTitle: "Welcome, {name}!",
    goodbyeTitle: "Goodbye, {name}",
    levelText: "Level {level}",
    levelUp: "Level up!",
    xp: "{xp} / {goal} XP",
  },
  fr: {
    blank: "Image",
    welcome: "Bienvenue",
    rank: "Niveau",
    level: "Niveau gagné",
    goodbye: "Au revoir",
    welcomeTitle: "Bienvenue, {name} !",
    goodbyeTitle: "Au revoir, {name}",
    levelText: "Niveau {level}",
    levelUp: "Niveau supérieur !",
    xp: "{xp} / {goal} XP",
  },
};

const MESSAGES: Record<Locale, { welcome: string; goodbye: string }> = {
  en: { welcome: "Glad to have you here.", goodbye: "We hope to see you again." },
  fr: { welcome: "Content de te voir parmi nous.", goodbye: "Au plaisir de te revoir." },
};

type Design = Pick<BotCanvas, "width" | "height" | "background" | "args" | "elements">;

function greeting(title: string, message: string, from: string, to: string): Design {
  return {
    width: 1024,
    height: 400,
    background: { type: "linear", from, to, angle: 25 },
    args: [NAME(), AVATAR(), argument("message", "text", { default: message })],
    elements: [
      makeElement({
        x: 760,
        y: -140,
        width: 420,
        height: 420,
        fill: solid("#FFFFFF14"),
        shape: { type: "ellipse" },
      }),
      avatar({ x: 64, y: 90, width: 220, height: 220 }, "#FFFFFF"),
      label(title, { x: 330, y: 120, width: 630, height: 90 }, 64, {
        bold: true,
        font: "bricolage_grotesque",
      }),
      label("{message}", { x: 332, y: 215, width: 628, height: 64 }, 28, { color: "#FFFFFFCC" }),
    ],
  };
}

function rank(words: (typeof WORDS)[Locale]): Design {
  const bar = { x: 270, y: 186, width: 620, height: 36 };
  return {
    width: 934,
    height: 282,
    background: solid("#151713"),
    args: [
      NAME(),
      AVATAR(),
      argument("level", "number", { default: "1", sample: "12" }),
      argument("xp", "number", { default: "0", sample: "340" }),
      argument("goal", "number", { default: "100", sample: "500" }),
      argument("accent", "color", { default: "#C6F135" }),
    ],
    elements: [
      avatar({ x: 44, y: 46, width: 190, height: 190 }, "{accent}"),
      label("{name}", { x: 270, y: 56, width: 400, height: 60 }, 44, {
        bold: true,
        font: "bricolage_grotesque",
      }),
      label(words.levelText, { x: 680, y: 62, width: 210, height: 50 }, 34, {
        bold: true,
        align: "end",
        color: "{accent}",
      }),
      label(words.xp, { x: 270, y: 134, width: 620, height: 36 }, 24, { color: "#A5AA9C" }),
      makeElement({ ...bar, fill: solid("#2C2F28"), shape: { type: "rectangle", radius: 18 } }),
      makeElement({
        ...bar,
        width: `${bar.width} * progress(xp, goal)`,
        fill: solid("{accent}"),
        shape: { type: "rectangle", radius: 18 },
      }),
    ],
  };
}

function level(words: (typeof WORDS)[Locale]): Design {
  const ring = { x: 106, y: 70, width: 300, height: 300 };
  return {
    width: 512,
    height: 512,
    background: { type: "radial", from: "#3B2A78", to: "#17112E" },
    args: [NAME(), AVATAR(), argument("level", "number", { default: "1", sample: "12" })],
    elements: [
      avatar({ x: 136, y: 100, width: 240, height: 240 }, "#17112E"),
      makeElement({
        ...ring,
        fill: { type: "linear", from: "#FEE75C", to: "#EB459E", angle: 90 },
        shape: { type: "arc", start: 0, sweep: 360, thickness: 12, rounded: false },
      }),
      label(words.levelUp, { x: 32, y: 392, width: 448, height: 34 }, 24, {
        align: "center",
        color: "#FEE75C",
        bold: true,
      }),
      label(`{name} · ${words.levelText}`, { x: 32, y: 428, width: 448, height: 50 }, 36, {
        align: "center",
        bold: true,
        font: "bricolage_grotesque",
      }),
    ],
  };
}

/** A new canvas. A blank one takes the size it is given. */
export function makeCanvas(
  template: TemplateId,
  locale: Locale,
  size: { width: number; height: number } = SIZE_PRESETS[0],
): BotCanvas {
  const words = WORDS[locale];
  const design = (): Design => {
    switch (template) {
      case "blank":
        return { ...size, background: solid("#1E1F22"), args: [], elements: [] };
      case "welcome":
        return greeting(words.welcomeTitle, MESSAGES[locale].welcome, "#4752C4", "#EB459E");
      case "goodbye":
        return greeting(words.goodbyeTitle, MESSAGES[locale].goodbye, "#2B2D31", "#4E5058");
      case "rank":
        return rank(words);
      case "level":
        return level(words);
    }
  };
  const { width, height, ...content } = design();
  return { id: newId(), name: words[template], width, height, ...content };
}

export type PartId = "bar" | "gauge" | "avatar";
export const CANVAS_PARTS: readonly PartId[] = ["bar", "gauge", "avatar"];

/** Elements that work together, with the arguments they read. */
export function makePart(
  part: PartId,
  canvas: Pick<BotCanvas, "width" | "height">,
): { elements: CanvasElement[]; args: CanvasArg[] } {
  const centered = (width: number, height: number): Frame => ({
    x: Math.round((canvas.width - width) / 2),
    y: Math.round((canvas.height - height) / 2),
    width,
    height,
  });
  const progress = [
    argument("value", "number", { default: "0", sample: "65" }),
    argument("max", "number", { default: "100" }),
  ];
  switch (part) {
    case "bar": {
      const height = Math.max(Math.round(canvas.height / 12), 12);
      const bar = centered(Math.round(canvas.width * 0.6), height);
      const shape = { type: "rectangle", radius: Math.round(height / 2) } as const;
      return {
        args: progress,
        elements: [
          makeElement({ ...bar, fill: solid("#FFFFFF33"), shape }),
          makeElement({
            ...bar,
            width: `${bar.width} * progress(value, max)`,
            fill: solid("#5865F2"),
            shape,
          }),
        ],
      };
    }
    case "gauge": {
      const side = Math.round(Math.min(canvas.width, canvas.height) / 2);
      const ring = centered(side, side);
      const arc = {
        type: "arc",
        start: 0,
        thickness: Math.max(Math.round(side / 10), 2),
      } as const;
      return {
        args: progress,
        elements: [
          makeElement({
            ...ring,
            fill: solid("#FFFFFF33"),
            shape: { ...arc, sweep: 360, rounded: false },
          }),
          makeElement({
            ...ring,
            fill: solid("#5865F2"),
            shape: { ...arc, sweep: "360 * progress(value, max)", rounded: true },
          }),
          label("{round(100 * progress(value, max))}%", ring, Math.round(side / 4), {
            bold: true,
            align: "center",
          }),
        ],
      };
    }
    case "avatar": {
      const side = Math.round(Math.min(canvas.width, canvas.height) / 2);
      return { args: [AVATAR()], elements: [avatar(centered(side, side), "#FFFFFF")] };
    }
  }
}
