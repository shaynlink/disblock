import { describe, expect, it } from "vite-plus/test";
import { SUPPORTED_LOCALES } from "../data/publicRoutes.ts";
import { type BotCanvas, type CanvasElement, PATH_SCALE, programCanvas } from "./canvas.ts";
import {
  alignTo,
  boundsOf,
  changeArg,
  contains,
  copyElements,
  drawElement,
  framePoints,
  moveElement,
  moveLayer,
  pasteElements,
  placeElement,
  readNames,
  reorder,
  resizeCanvas,
  resizeFrame,
  rotationTowards,
  simplify,
  snapFrame,
} from "./edit.ts";
import { CANVAS_PARTS, CANVAS_TEMPLATES, makeCanvas, makePart } from "./presets.ts";
import { readCanvases } from "./read.ts";
import { canvasProblems, drawCanvas, resolveCanvas, sampleValues } from "./resolve.ts";

const FRAME = { x: 100, y: 100, width: 200, height: 100, rotation: 0 };

function box(id: string, look: Partial<CanvasElement> = {}): CanvasElement {
  return {
    ...drawElement("rectangle", { x: 0, y: 0, width: 10, height: 10 }, ""),
    id,
    ...look,
  };
}

function canvasOf(elements: CanvasElement[], args: BotCanvas["args"] = []): BotCanvas {
  return { ...makeCanvas("blank", "en"), elements, args };
}

const ids = (elements: readonly CanvasElement[]) => elements.map(({ id }) => id).join("");

describe("frames", () => {
  it("bounds a turned frame", () => {
    expect(boundsOf({ ...FRAME, rotation: 90 })).toEqual({
      x: expect.closeTo(150),
      y: expect.closeTo(50),
      width: expect.closeTo(100),
      height: expect.closeTo(200),
    });
  });

  it("finds points in a turned frame, and near a line", () => {
    const turned = { ...FRAME, rotation: 90 };
    expect(contains(turned, { x: 200, y: 60 }, 0)).toBe(true);
    expect(contains(FRAME, { x: 200, y: 60 }, 0)).toBe(false);
    expect(contains({ ...FRAME, height: 0 }, { x: 200, y: 104 }, 6)).toBe(true);
  });

  it("resizes from a side or a corner, the opposite one staying still", () => {
    expect(resizeFrame(FRAME, { x: 1, y: 0 }, { x: 50, y: 30 }, false)).toEqual({
      x: 100,
      y: 100,
      width: 250,
      height: 100,
    });
    expect(resizeFrame(FRAME, { x: -1, y: -1 }, { x: 50, y: 20 }, false)).toEqual({
      x: 150,
      y: 120,
      width: 150,
      height: 80,
    });
    expect(resizeFrame(FRAME, { x: 1, y: 1 }, { x: 200, y: 0 }, true)).toEqual({
      x: 100,
      y: 100,
      width: 400,
      height: 200,
    });
    expect(resizeFrame(FRAME, { x: 1, y: 0 }, { x: -900, y: 0 }, false).width).toBe(1);
  });

  it("keeps the opposite side of a turned frame still", () => {
    const turned = { ...FRAME, rotation: 90 };
    const resized = resizeFrame(turned, { x: 1, y: 0 }, { x: 0, y: 40 }, false);
    expect(resized.width).toBe(240);
    const [before, after] = [boundsOf(turned), boundsOf({ ...resized, rotation: 90 })];
    expect(after.y).toBeCloseTo(before.y);
    expect(after.height).toBeCloseTo(240);
  });

  it("turns towards the pointer, catching straight angles", () => {
    expect(rotationTowards(FRAME, { x: 200, y: 0 }, false)).toBe(0);
    expect(rotationTowards(FRAME, { x: 400, y: 152 }, false)).toBe(90);
    expect(rotationTowards(FRAME, { x: 0, y: 150 }, false)).toBe(270);
    expect(rotationTowards(FRAME, { x: 300, y: 110 }, true) % 15).toBe(0);
  });

  it("snaps to the sides and centres of the others", () => {
    const others = [{ x: 0, y: 0, width: 1000, height: 400 }];
    expect(snapFrame({ x: 397, y: 60, width: 200, height: 100 }, others, 6)).toEqual({
      x: 3,
      y: 0,
      guides: [{ axis: "x", at: 500 }],
    });
    expect(snapFrame({ x: 300, y: 60, width: 200, height: 100 }, others, 6).guides).toEqual([
      { axis: "x", at: 500 },
    ]);
    expect(snapFrame({ x: 310, y: 60, width: 111, height: 100 }, others, 6).guides).toEqual([]);
  });

  it("lines up with an area", () => {
    const area = { x: 0, y: 0, width: 1000, height: 400 };
    expect(alignTo(FRAME, area, "center")).toEqual({ x: 300, y: 0 });
    expect(alignTo(FRAME, area, "bottom")).toEqual({ x: 0, y: 200 });
  });
});

describe("elements", () => {
  it("leaves formulas alone when moved or resized", () => {
    const bar = box("a", { width: "400 * progress(xp, goal)" });
    expect(moveElement(bar, { x: 5.4, y: 2 })).toMatchObject({ x: 5, y: 2, width: bar.width });
    expect(placeElement(bar, { x: 1, y: 2, width: 3, height: 4 })).toMatchObject({
      x: 1,
      width: bar.width,
      height: 4,
    });
  });

  it("changes the order of layers", () => {
    const elements = ["a", "b", "c", "d"].map((id) => box(id));
    expect(ids(reorder(elements, new Set(["a", "c"]), "front"))).toBe("bdac");
    expect(ids(reorder(elements, new Set(["d"]), "back"))).toBe("dabc");
    expect(ids(reorder(elements, new Set(["a", "b"]), "forward"))).toBe("cabd");
    expect(ids(reorder(elements, new Set(["c", "d"]), "forward"))).toBe("abcd");
    expect(ids(reorder(elements, new Set(["b", "c"]), "backward"))).toBe("bcad");
    expect(ids(moveLayer(elements, "a", "c"))).toBe("bcad");
    expect(ids(moveLayer(elements, "d", "b"))).toBe("adbc");
  });

  it("renames an argument wherever it is read", () => {
    const canvas: BotCanvas = {
      ...canvasOf(
        [
          box("a", {
            width: "400 * progress(xp, goal)",
            visible_if: "xp > 0",
            fill: { type: "solid", color: "{accent}" },
          }),
          {
            ...drawElement("text", { x: 0, y: 0, width: 10, height: 10 }, "{xp} XP, 'xp'"),
            id: "b",
          },
        ],
        ["xp", "goal", "accent"].map((name) => ({
          id: name,
          name,
          kind: "text",
          default: "",
          sample: "",
        })),
      ),
      background: { type: "linear", from: "{accent}", to: "#000000", angle: "xp" },
    };
    const renamed = changeArg(changeArg(canvas, "xp", { name: "points" }), "accent", {
      name: "tint",
    });
    expect(renamed.elements[0]).toMatchObject({
      width: "400 * progress(points, goal)",
      visible_if: "points > 0",
      fill: { color: "{tint}" },
    });
    expect(renamed.elements[1].shape).toMatchObject({ text: "{points} XP, 'xp'" });
    expect(renamed.background).toEqual({
      type: "linear",
      from: "{tint}",
      to: "#000000",
      angle: "points",
    });
  });

  it("pastes elements with the arguments they read", () => {
    const { elements, args } = makePart("bar", { width: 1000, height: 400 });
    const source = canvasOf(elements, args);
    expect([...readNames(elements[1])].sort()).toEqual(["max", "value"]);
    const clip = copyElements(source, new Set([elements[1].id]));
    const { canvas, added } = pasteElements(canvasOf([]), clip, 20);
    expect(canvas.args.map(({ name }) => name)).toEqual(["value", "max"]);
    expect(canvas.elements.map(({ id }) => id)).toEqual(added);
    expect(added[0]).not.toBe(elements[1].id);
    expect(pasteElements(source, clip, 20).canvas.args).toEqual(source.args);
  });
});

describe("drawings", () => {
  it("places points in their frame", () => {
    expect(
      framePoints([
        { x: 10, y: 20 },
        { x: 110, y: 70 },
        { x: 60, y: 20 },
      ]),
    ).toEqual({
      frame: { x: 10, y: 20, width: 100, height: 50 },
      points: [
        [0, 0],
        [PATH_SCALE, PATH_SCALE],
        [PATH_SCALE / 2, 0],
      ],
    });
  });

  it("drops the points a line does not need", () => {
    const line = Array.from({ length: 50 }, (_, x) => ({ x, y: 0 }));
    expect(simplify(line, 1)).toEqual([line[0], line[49]]);
    const corner = [...line, ...Array.from({ length: 50 }, (_, y) => ({ x: 49, y }))];
    expect(simplify(corner, 1)).toHaveLength(3);
  });
});

describe("resizing a canvas", () => {
  it("scales what it shows, formulas included, or leaves it", () => {
    const canvas = {
      ...canvasOf([box("a", { x: 100, y: "xp", width: "xp * 2", height: 50 })]),
      width: 1000,
      height: 400,
      args: [{ id: "xp", name: "xp", kind: "number", default: "", sample: "10" }],
    } satisfies BotCanvas;
    expect(resizeCanvas(canvas, 500, 200, false).elements).toEqual(canvas.elements);
    const half = resizeCanvas(canvas, 500, 200, true);
    const [drawn] = resolveCanvas(half, sampleValues(half)).elements;
    expect(drawn).toMatchObject({ x: 50, y: 5, width: 10, height: 25 });
  });
});

describe("presets", () => {
  it("can all be published, and read back as they were", () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const template of CANVAS_TEMPLATES) {
        const canvas = makeCanvas(template, locale);
        expect(canvasProblems(canvas), `${template} ${locale}`).toEqual([]);
        expect(readCanvases(JSON.parse(JSON.stringify([canvas])))).toEqual([canvas]);
      }
    }
    for (const part of CANVAS_PARTS) {
      const { elements, args } = makePart(part, { width: 1000, height: 400 });
      expect(canvasProblems(canvasOf(elements, args)), part).toEqual([]);
    }
  });

  it("draws a progress bar from the values it is given", () => {
    const program = programCanvas(makeCanvas("rank", "en"));
    const width = (xp: string) =>
      drawCanvas(program, { xp, goal: "200", accent: "#FF0000" }).elements.at(-1)?.width;
    expect(width("50")).toBe(155);
    expect(width("1000")).toBe(620);
    expect(width("")).toBe(0);
  });
});

describe("reading saved canvases", () => {
  it("survives anything", () => {
    for (const state of [null, 3, "x", {}, [null, 4, {}], [{ id: "a", elements: [{}] }]]) {
      expect(Array.isArray(readCanvases(state))).toBe(true);
    }
  });
});
