import { expect, it } from "vite-plus/test";
import { makeCanvas } from "../../canvas/presets.ts";
import { startStudio, studioReducer } from "./studioState.ts";

const canvas = makeCanvas("rank", "en");
const named = (name: string) => ({ ...canvas, name });

it("undoes a gesture at once, and each change on its own", () => {
  let state = startStudio(canvas);
  const edit = (name: string, key: string | undefined, at: number) => {
    state = studioReducer(state, { type: "edit", canvas: named(name), key, at });
  };
  edit("a", "name", 0);
  edit("ab", "name", 100);
  edit("abc", "name", 5_000);
  edit("b", undefined, 5_001);
  expect(state.past.map(({ name }) => name)).toEqual([canvas.name, "ab", "abc"]);
  state = studioReducer(state, { type: "undo" });
  state = studioReducer(state, { type: "undo" });
  expect(state.canvas.name).toBe("ab");
  state = studioReducer(state, { type: "redo" });
  expect(state.canvas.name).toBe("abc");
  edit("other", "name", 5_002);
  expect(state.future).toEqual([]);
});

it("forgets the selection of what is gone", () => {
  const [first, second] = canvas.elements;
  let state = studioReducer(startStudio(canvas), {
    type: "select",
    ids: [first.id, second.id, "nothing"],
  });
  expect([...state.selection]).toEqual([first.id, second.id]);
  state = studioReducer(state, {
    type: "edit",
    canvas: { ...canvas, elements: canvas.elements.slice(1) },
    at: 0,
  });
  expect([...state.selection]).toEqual([second.id]);
});
