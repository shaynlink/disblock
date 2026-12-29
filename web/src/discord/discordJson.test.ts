import { describe, expect, it } from "vite-plus/test";
import type { ActionRowSpec, Embed } from "../types.ts";
import {
  DiscordJsonReadError,
  colorIntToHex,
  componentRowsFromJson,
  componentRowsToJson,
  embedFromJson,
  embedToJson,
  hexToColorInt,
  messageFromJson,
} from "./discordJson.ts";

const SENT_AT = new Date("2026-12-07T12:00:00.000Z");

const EMBED: Embed = {
  title: "Rules",
  url: "https://example.com/rules",
  description: "Be kind.",
  color: "#5865F2",
  author: { name: "Mods", icon_url: "https://example.com/mods.png" },
  footer: { text: "Thanks" },
  thumbnail_url: "https://example.com/thumb.png",
  fields: [{ name: "One", value: "No spam", inline: true }],
  timestamp: true,
};

describe("Discord JSON", () => {
  it("converts colours between hex and Discord's integers", () => {
    expect(hexToColorInt("#5865F2")).toBe(5793266);
    expect(hexToColorInt("5865f2")).toBe(5793266);
    expect(hexToColorInt("#fff")).toBeNull();
    expect(colorIntToHex(5793266)).toBe("#5865F2");
    expect(colorIntToHex(0)).toBe("#000000");
    expect(colorIntToHex(0x1000000)).toBeNull();
  });

  it("writes an embed as Discord's API reads it, and reads it back", () => {
    const json = embedToJson(EMBED, SENT_AT);
    expect(json).toEqual({
      title: "Rules",
      url: "https://example.com/rules",
      description: "Be kind.",
      color: 5793266,
      timestamp: "2026-12-07T12:00:00.000Z",
      author: { name: "Mods", icon_url: "https://example.com/mods.png" },
      footer: { text: "Thanks" },
      thumbnail: { url: "https://example.com/thumb.png" },
      fields: [{ name: "One", value: "No spam", inline: true }],
    });
    expect(embedFromJson(json)).toEqual({
      ...EMBED,
      author: { name: "Mods", url: undefined, icon_url: "https://example.com/mods.png" },
      footer: { text: "Thanks", icon_url: undefined },
      image_url: undefined,
    });
  });

  it("writes components as action rows and reads buttons and select menus back", () => {
    const rows: ActionRowSpec[] = [
      {
        type: "buttons",
        buttons: [
          {
            type: "action",
            id: "ok",
            label: "OK",
            emoji: "<:yes:123456789012345678>",
            style: "success",
            disabled: false,
          },
          { type: "link", url: "https://example.com", label: "Site", disabled: false },
        ],
      },
      {
        type: "select_menu",
        id: "roles",
        placeholder: "Pick",
        disabled: false,
        options: [{ label: "Red", value: "red", default: true }],
      },
      {
        type: "entity_select_menu",
        id: "where",
        kind: "channel",
        disabled: false,
        channel_types: ["text", "forum"],
      },
    ];
    const json = componentRowsToJson(rows);
    expect(json[0]).toEqual({
      type: 1,
      components: [
        {
          type: 2,
          style: 3,
          custom_id: "ok",
          label: "OK",
          emoji: { id: "123456789012345678", name: "yes" },
        },
        { type: 2, style: 5, url: "https://example.com", label: "Site" },
      ],
    });
    expect(json[2]?.components[0]).toEqual({ type: 8, custom_id: "where", channel_types: [0, 15] });
    expect(componentRowsFromJson(json)).toEqual([
      rows[0],
      {
        type: "select_menu",
        id: "roles",
        placeholder: "Pick",
        min_values: undefined,
        max_values: undefined,
        disabled: false,
        options: [
          { label: "Red", value: "red", description: undefined, emoji: undefined, default: true },
        ],
      },
      {
        type: "entity_select_menu",
        id: "where",
        kind: "channel",
        placeholder: undefined,
        min_values: undefined,
        max_values: undefined,
        disabled: false,
        channel_types: ["text", "forum"],
      },
    ]);
  });

  it("reads a pasted message or a lone embed, and explains what it cannot read", () => {
    expect(messageFromJson('{"content":"hi","embeds":[{"title":"T"}]}').embeds[0]?.title).toBe("T");
    expect(messageFromJson('{"title":"Lone"}').embeds[0]?.title).toBe("Lone");
    expect(() => messageFromJson("{nope")).toThrow(DiscordJsonReadError);
    expect(() => messageFromJson("[1, 2]")).toThrow(
      expect.objectContaining({ reason: "not_a_message" }),
    );
  });
});
