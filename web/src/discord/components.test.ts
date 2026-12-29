import { describe, expect, it } from "vite-plus/test";
import type { ActionRowSpec } from "../types.ts";
import { DISCORD_LIMITS } from "./discordLimits.ts";
import {
  ComponentsJsonError,
  componentEditorAdjustments,
  exportComponentRowsJson,
  isPendingComponentsSpec,
  parseComponentsJson,
  validateComponentRows,
} from "./components.ts";

describe("Discord components builder", () => {
  it("validates a valid mix of buttons, string select and entity select rows", () => {
    const rows: ActionRowSpec[] = [
      {
        type: "buttons",
        buttons: [
          { type: "action", id: "verify", label: "Verify", style: "success", disabled: false },
          { type: "link", url: "https://disblock.org", label: "Docs", disabled: false },
        ],
      },
      {
        type: "select_menu",
        id: "roles",
        placeholder: "Choose roles",
        min_values: 1,
        max_values: 2,
        disabled: false,
        options: [
          { label: "News", value: "news", default: true },
          { label: "Events", value: "events", default: false },
        ],
      },
      {
        type: "entity_select_menu",
        id: "channels",
        kind: "channel",
        min_values: 1,
        max_values: 1,
        disabled: false,
        channel_types: ["text", "forum"],
      },
    ];

    expect(validateComponentRows(rows)).toEqual([]);
    const json = JSON.stringify(exportComponentRowsJson(rows));
    const parsed = parseComponentsJson(json);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toEqual(rows);
  });

  it("enforces row and button limits at both edges", () => {
    const row = (index: number): ActionRowSpec => ({
      type: "buttons",
      buttons: Array.from({ length: DISCORD_LIMITS.MAX_ROW_BUTTONS }, (_, b) => ({
        type: "action",
        id: `b_${index}_${b}`,
        label: "A".repeat(DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN),
        style: "primary",
        disabled: false,
      })),
    });

    const fiveRows = Array.from({ length: DISCORD_LIMITS.MAX_COMPONENT_ROWS }, (_, i) => row(i));
    expect(validateComponentRows(fiveRows)).toEqual([]);

    const sixRows = [...fiveRows, row(5)];
    expect(validateComponentRows(sixRows)).toContainEqual({
      path: "components",
      code: "too_many_rows",
      value: DISCORD_LIMITS.MAX_COMPONENT_ROWS,
    });

    const sixButtons: ActionRowSpec[] = [
      {
        type: "buttons",
        buttons: Array.from({ length: DISCORD_LIMITS.MAX_ROW_BUTTONS + 1 }, (_, b) => ({
          type: "action",
          id: `btn_${b}`,
          label: "Ok",
          style: "primary",
          disabled: false,
        })),
      },
    ];
    expect(validateComponentRows(sixButtons)).toContainEqual({
      path: "components[0].components",
      code: "too_many_buttons",
      value: DISCORD_LIMITS.MAX_ROW_BUTTONS,
    });

    const longLabel: ActionRowSpec[] = [
      {
        type: "buttons",
        buttons: [
          {
            type: "action",
            id: "b1",
            label: "A".repeat(DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN + 1),
            style: "primary",
            disabled: false,
          },
        ],
      },
    ];
    expect(validateComponentRows(longLabel)).toContainEqual({
      path: "components[0].components[0].label",
      code: "button_label_too_long",
      value: DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN,
    });
  });

  it("enforces unique custom_id and link button URL exclusivity", () => {
    const duplicateRows: ActionRowSpec[] = [
      {
        type: "buttons",
        buttons: [
          { type: "action", id: "same", label: "One", style: "primary", disabled: false },
          { type: "action", id: "same", label: "Two", style: "secondary", disabled: false },
        ],
      },
      {
        type: "select_menu",
        id: "same",
        disabled: false,
        options: [{ label: "A", value: "a", default: false }],
      },
    ];
    const errors = validateComponentRows(duplicateRows);
    expect(errors.filter((e) => e.code === "duplicate_custom_id")).toHaveLength(2);

    const urlErrors = validateComponentRows([
      {
        type: "buttons",
        buttons: [
          {
            type: "action",
            id: "act",
            label: "Act",
            style: "primary",
            disabled: false,
            url: "https://example.com",
          } as never,
          {
            type: "link",
            url: "ftp://invalid.example",
            label: "Bad",
            disabled: false,
            id: "extra",
          } as never,
          {
            type: "link",
            url: `https://example.com/${"x".repeat(DISCORD_LIMITS.MAX_BUTTON_URL_LEN)}`,
            label: "Long",
            disabled: false,
          },
        ],
      },
    ]);
    expect(urlErrors.map((e) => e.code)).toEqual([
      "action_button_has_url",
      "link_button_has_custom_id",
      "invalid_button_url",
      "button_url_too_long",
    ]);
  });

  it("checks select menu bounds min <= max <= options.length and option limits", () => {
    const badBounds: ActionRowSpec[] = [
      {
        type: "select_menu",
        id: "m1",
        min_values: 3,
        max_values: 2,
        disabled: false,
        options: [
          { label: "One", value: "one", default: true },
          { label: "Two", value: "one", default: true },
        ],
      },
    ];
    const errors = validateComponentRows(badBounds);
    expect(errors.map((e) => e.code)).toContain("select_min_exceeds_max");
    expect(errors.map((e) => e.code)).toContain("duplicate_option_value");

    const maxExceedsOptions: ActionRowSpec[] = [
      {
        type: "select_menu",
        id: "m2",
        min_values: 1,
        max_values: 3,
        disabled: false,
        options: [{ label: "Only", value: "only", default: false }],
      },
    ];
    expect(validateComponentRows(maxExceedsOptions).map((e) => e.code)).toContain(
      "select_max_exceeds_options",
    );
  });

  it("reports JSON import errors cleanly", () => {
    expect(() => parseComponentsJson("{bad")).toThrow(ComponentsJsonError);
    expect(() => parseComponentsJson('{"hello":"world"}')).toThrow(
      expect.objectContaining({ reason: "not_components" }),
    );
    const linkWithId = parseComponentsJson(
      JSON.stringify([
        {
          type: 1,
          components: [{ type: 2, style: 5, url: "https://a.b", custom_id: "nope", label: "X" }],
        },
      ]),
    );
    expect(linkWithId.errors.map((e) => e.code)).toContain("link_button_has_custom_id");
  });

  it("validates pending components guard and editor adjustments", () => {
    const valid = {
      content: "Pick",
      rows: [
        {
          type: "entity_select_menu" as const,
          id: "ch",
          kind: "channel" as const,
          min_values: 0,
          max_values: 1,
          disabled: false,
          channel_types: ["text" as const, "forum" as const],
        },
      ],
    };
    expect(isPendingComponentsSpec(valid)).toBe(true);
    expect(isPendingComponentsSpec({ content: "x", rows: [{ type: "unknown" }] })).toBe(false);
    expect(componentEditorAdjustments(valid.rows)).toEqual([
      "min_values_zero",
      "multiple_channel_types",
    ]);
  });
});
