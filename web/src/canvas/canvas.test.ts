import { expect, it } from "vite-plus/test";
import cases from "../../../crates/program/fixtures/canvas_units.json";
import { extraCanvasUnits } from "./canvas.ts";

it("shows the cost of a size as the runtime counts it", () => {
  for (const { units, ...size } of cases) {
    expect(extraCanvasUnits(size), `${size.width} × ${size.height}`).toBe(units);
  }
});
