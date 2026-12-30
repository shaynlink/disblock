import { describe, expect, it } from "vite-plus/test";
import fixtures from "../../../crates/program/fixtures/watermark.json";
import type { ComponentRow, Embed } from "../types.ts";
import { DISCORD_LIMITS } from "../discord/discordLimits.ts";
import {
  LAYOUT_WATERMARK,
  WATERMARK_TEXT,
  applyLayoutWatermark,
  applyWatermark,
  isWatermarked,
} from "./watermark.ts";

type TextSpec = string | (string | (string | number)[])[];

interface EmbedSpec {
  title?: TextSpec;
  description?: TextSpec;
  footer?: { text: TextSpec; icon_url?: TextSpec };
  fields?: { name: TextSpec; value: TextSpec }[];
}

function text(spec: TextSpec): string {
  if (typeof spec === "string") {
    return spec;
  }
  return spec
    .map((part) => (typeof part === "string" ? part : String(part[0]).repeat(Number(part[1]))))
    .join("");
}

function embed(spec: EmbedSpec): Embed {
  return {
    ...(spec.title !== undefined ? { title: text(spec.title) } : {}),
    ...(spec.description !== undefined ? { description: text(spec.description) } : {}),
    ...(spec.footer
      ? {
          footer: {
            text: text(spec.footer.text),
            ...(spec.footer.icon_url !== undefined ? { icon_url: text(spec.footer.icon_url) } : {}),
          },
        }
      : {}),
    fields: (spec.fields ?? []).map((field) => ({
      name: text(field.name),
      value: text(field.value),
      inline: false,
    })),
    timestamp: false,
  };
}

const cases = fixtures.cases as unknown as {
  name: string;
  icon_url: string | null;
  embeds: EmbedSpec[];
  expected: EmbedSpec[];
}[];

describe("applyWatermark", () => {
  it.each(cases.map((fixture) => [fixture.name, fixture] as const))("%s", (_, fixture) => {
    const sent = applyWatermark(fixture.embeds.map(embed), fixture.icon_url);
    expect(sent).toEqual(fixture.expected.map(embed));
    for (const footer of sent.flatMap((item) => (item.footer ? [item.footer] : []))) {
      expect(Array.from(footer.text).length).toBeLessThanOrEqual(
        DISCORD_LIMITS.MAX_EMBED_FOOTER_TEXT_LEN,
      );
    }
  });

  it("leaves the embeds it is given untouched", () => {
    const embeds: Embed[] = [{ title: "Hi", fields: [], timestamp: false }];
    const sent = applyWatermark(embeds, null);
    expect(embeds[0].footer).toBeUndefined();
    expect(sent[0].footer?.text).toBe(WATERMARK_TEXT);
  });
});

const layouts = fixtures.layouts as unknown as {
  name: string;
  content?: TextSpec;
  texts?: TextSpec[];
  separators?: number;
  files?: number;
  in_container?: boolean;
  marked: boolean;
}[];

describe("applyLayoutWatermark", () => {
  it.each(layouts.map((fixture) => [fixture.name, fixture] as const))("%s", (_, fixture) => {
    const parts: ComponentRow[] = [
      ...(fixture.texts ?? []).map((spec) => ({ type: "text" as const, content: text(spec) })),
      ...Array.from({ length: fixture.separators ?? 0 }, () => ({
        type: "separator" as const,
        line: true,
        large: false,
      })),
    ];
    const components: ComponentRow[] = fixture.in_container
      ? [{ type: "container", spoiler: false, components: parts }]
      : parts;
    const sent = applyLayoutWatermark({
      content: text(fixture.content ?? ""),
      components,
      files: fixture.files ?? 0,
    });
    expect(sent).toEqual(
      fixture.marked ? [...components, { type: "text", content: LAYOUT_WATERMARK }] : components,
    );
    expect(isWatermarked({ components: sent })).toBe(fixture.marked);
  });
});
