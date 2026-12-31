import { describe, expect, it } from "vite-plus/test";
import { isCanvasImage } from "../canvas/resolve.ts";
import { messageMediaIds } from "../blocks/messageMedia.ts";
import { isValidImageUrl } from "../blocks/validate.ts";
import { imageSource, mediaAddress, mediaId } from "./media.ts";
import type { ComponentRow } from "../types.ts";
import { type Drawn, encode, fitIn, ImportError, nameOf } from "./mediaImport.ts";

const ID = "0192f0c1-2a3b-4c5d-8e6f-0123456789ab";

describe("images of the Cloud", () => {
  it("are named by their id, and nothing else", () => {
    expect(mediaId(mediaAddress(ID))).toBe(ID);
    for (const other of ["media:", "media:../me", `media:${ID}/file`, ID, `media:${ID}?a=1`]) {
      expect(mediaId(other)).toBeNull();
    }
  });

  it("are read from the API, and the others from the web", () => {
    expect(imageSource(`media:${ID}`, "42")).toBe(`/api/bots/42/media/${ID}/file`);
    // A page that shows no bot has no Cloud.
    expect(imageSource(`media:${ID}`, null)).toBeUndefined();
    expect(imageSource("https://example.com/a.png", null)).toBe("https://example.com/a.png");
    for (const none of [undefined, "", "media:nope", "javascript:alert(1)", "data:image/png,a"]) {
      expect(imageSource(none, "42")).toBeUndefined();
    }
  });

  it("are accepted wherever a message shows an image", () => {
    expect(isValidImageUrl(`media:${ID}`)).toBe(true);
    expect(isValidImageUrl("https://example.com/a.png")).toBe(true);
    expect(isValidImageUrl("media:nope")).toBe(false);
    expect(isCanvasImage(`media:${ID}`)).toBe(true);
    expect(isCanvasImage("http://example.com/a.png")).toBe(false);
  });

  it("are counted once in a message", () => {
    const image = `media:${ID}`;
    const embed = { fields: [], timestamp: false, image_url: image, thumbnail_url: image };
    const other = { ...embed, image_url: "https://example.com/a.png", thumbnail_url: undefined };
    expect([...messageMediaIds({ embeds: [embed, other] })]).toEqual([ID]);
    expect(messageMediaIds({}).size).toBe(0);
  });

  it("are counted in layouts, inside containers too", () => {
    const image = (id: string) => ({ url: mediaAddress(id), spoiler: false });
    const second = ID.replace("0192", "0193");
    const third = ID.replace("0192", "0194");
    const web = { url: "https://example.com/a.png", spoiler: false };
    const components: ComponentRow[] = [
      { type: "gallery", images: [image(ID), image(second), web] },
      {
        type: "container",
        spoiler: false,
        components: [
          { type: "text", content: "Hello" },
          { type: "section", content: "Hi", accessory: { type: "image", image: image(third) } },
        ],
      },
    ];
    const embeds = [{ fields: [], timestamp: false, image_url: mediaAddress(ID) }];
    expect([...messageMediaIds({ embeds, components })]).toEqual([ID, second, third]);
  });
});

describe("importing an image", () => {
  it("reduces it without changing its shape", () => {
    expect(fitIn({ width: 4_096, height: 1_024 }, 2_048)).toEqual({ width: 2_048, height: 512 });
    expect(fitIn({ width: 300, height: 200 }, 2_048)).toEqual({ width: 300, height: 200 });
    expect(fitIn({ width: 9_000, height: 1 }, 2_048)).toEqual({ width: 2_048, height: 1 });
  });

  /** A browser that can write `types`, and answers with a PNG for the others. */
  const browser = (types: readonly string[], opaque: boolean): Drawn => ({
    encode: (type) =>
      Promise.resolve(new Blob(["x"], { type: types.includes(type) ? type : "image/png" })),
    isOpaque: () => opaque,
  });

  it("writes WebP, or what keeps the image right where it cannot", async () => {
    const all = ["image/webp", "image/jpeg", "image/png"];
    expect((await encode(browser(all, false))).type).toBe("image/webp");
    const safari = ["image/jpeg", "image/png"];
    expect((await encode(browser(safari, true))).type).toBe("image/jpeg");
    expect((await encode(browser(safari, false))).type).toBe("image/png");
    const broken: Drawn = { encode: () => Promise.resolve(null), isOpaque: () => true };
    await expect(encode(broken)).rejects.toThrow(ImportError);
  });

  it("names it after its file", () => {
    expect(nameOf("holiday.photo.jpg")).toBe("holiday.photo");
    expect(nameOf("logo")).toBe("logo");
    expect(nameOf(".png")).toBe(".png");
  });
});
