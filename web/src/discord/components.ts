import type {
  ButtonSpec,
  ChannelFilter,
  ActionRowSpec,
  EntitySelectKind,
  SelectOption,
} from "../types.ts";
import {
  type DiscordActionRowJson,
  componentRowsFromJson,
  componentRowsToJson,
} from "./discordJson.ts";
import { DISCORD_LIMITS } from "./discordLimits.ts";

export interface PendingComponentsSpec {
  content: string;
  rows: ActionRowSpec[];
}

export type ComponentErrorCode =
  | "too_many_rows"
  | "empty_row"
  | "too_many_buttons"
  | "empty_button"
  | "button_label_too_long"
  | "missing_custom_id"
  | "custom_id_too_long"
  | "duplicate_custom_id"
  | "action_button_has_url"
  | "link_button_has_custom_id"
  | "invalid_button_url"
  | "button_url_too_long"
  | "select_placeholder_too_long"
  | "missing_select_options"
  | "too_many_select_options"
  | "select_min_invalid"
  | "select_max_invalid"
  | "select_min_exceeds_max"
  | "select_max_exceeds_options"
  | "option_label_missing"
  | "option_label_too_long"
  | "option_value_missing"
  | "option_value_too_long"
  | "duplicate_option_value"
  | "option_description_too_long"
  | "too_many_default_options"
  | "channel_types_not_allowed"
  | "mixed_row_components"
  | "unsupported_component";

export interface ComponentValidationError {
  path: string;
  code: ComponentErrorCode;
  value?: string | number;
}

export type ComponentsJsonReadReason = "invalid_json" | "not_components";

export class ComponentsJsonError extends Error {
  readonly reason: ComponentsJsonReadReason;

  constructor(reason: ComponentsJsonReadReason) {
    super(reason);
    this.reason = reason;
    this.name = "ComponentsJsonError";
  }
}

const VALID_BUTTON_STYLES = new Set(["primary", "secondary", "success", "danger"]);
const VALID_ENTITY_KINDS = new Set<EntitySelectKind>(["user", "role", "mentionable", "channel"]);
const VALID_CHANNEL_FILTERS = new Set<ChannelFilter>([
  "text",
  "voice",
  "announcement",
  "forum",
  "stage",
  "category",
  "media",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function charLength(value: string): number {
  return Array.from(value).length;
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function checkCustomId(
  id: string,
  path: string,
  seenIds: Set<string>,
  errors: ComponentValidationError[],
): void {
  const trimmed = id.trim();
  if (!trimmed) {
    errors.push({ path, code: "missing_custom_id" });
    return;
  }
  if (charLength(trimmed) > DISCORD_LIMITS.MAX_CUSTOM_ID_LEN) {
    errors.push({ path, code: "custom_id_too_long", value: DISCORD_LIMITS.MAX_CUSTOM_ID_LEN });
  }
  if (seenIds.has(trimmed)) {
    errors.push({ path, code: "duplicate_custom_id", value: trimmed });
  } else {
    seenIds.add(trimmed);
  }
}

function validateSelectBounds(
  rowPath: string,
  minValues: number | undefined,
  maxValues: number | undefined,
  optionCap: number,
  enforceOptionCap: boolean,
  errors: ComponentValidationError[],
): { min: number; max: number } {
  const min = minValues ?? 1;
  const max = maxValues ?? 1;
  if (!Number.isInteger(min) || min < 0 || min > DISCORD_LIMITS.MAX_SELECT_OPTIONS) {
    errors.push({
      path: `${rowPath}.min_values`,
      code: "select_min_invalid",
      value: DISCORD_LIMITS.MAX_SELECT_OPTIONS,
    });
  }
  if (!Number.isInteger(max) || max < 1 || max > DISCORD_LIMITS.MAX_SELECT_OPTIONS) {
    errors.push({
      path: `${rowPath}.max_values`,
      code: "select_max_invalid",
      value: DISCORD_LIMITS.MAX_SELECT_OPTIONS,
    });
  }
  if (Number.isInteger(min) && Number.isInteger(max) && min > max) {
    errors.push({ path: `${rowPath}.min_values`, code: "select_min_exceeds_max" });
  }
  if (enforceOptionCap && Number.isInteger(max) && optionCap > 0 && max > optionCap) {
    errors.push({
      path: `${rowPath}.max_values`,
      code: "select_max_exceeds_options",
      value: optionCap,
    });
  }
  return { min, max };
}

/** Checks component rows against Discord's limits and structural constraints. */
export function validateComponentRows(rows: ActionRowSpec[]): ComponentValidationError[] {
  const errors: ComponentValidationError[] = [];
  if (rows.length > DISCORD_LIMITS.MAX_COMPONENT_ROWS) {
    errors.push({
      path: "components",
      code: "too_many_rows",
      value: DISCORD_LIMITS.MAX_COMPONENT_ROWS,
    });
  }

  const seenIds = new Set<string>();

  rows.forEach((row, rowIndex) => {
    const rowPath = `components[${rowIndex}]`;
    if (row.type === "buttons") {
      if (row.buttons.length === 0) {
        errors.push({ path: rowPath, code: "empty_row" });
        return;
      }
      if (row.buttons.length > DISCORD_LIMITS.MAX_ROW_BUTTONS) {
        errors.push({
          path: `${rowPath}.components`,
          code: "too_many_buttons",
          value: DISCORD_LIMITS.MAX_ROW_BUTTONS,
        });
      }
      row.buttons.forEach((button, btnIndex) => {
        const btnPath = `${rowPath}.components[${btnIndex}]`;
        const extra = button as ButtonSpec & { url?: unknown; id?: unknown };
        if (button.label && charLength(button.label) > DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN) {
          errors.push({
            path: `${btnPath}.label`,
            code: "button_label_too_long",
            value: DISCORD_LIMITS.MAX_BUTTON_LABEL_LEN,
          });
        }
        if (!button.label?.trim() && !button.emoji?.trim()) {
          errors.push({ path: btnPath, code: "empty_button" });
        }
        if (button.type === "action") {
          checkCustomId(button.id, `${btnPath}.custom_id`, seenIds, errors);
          if (typeof extra.url === "string" && extra.url.trim() !== "") {
            errors.push({ path: `${btnPath}.url`, code: "action_button_has_url" });
          }
        } else {
          if (typeof extra.id === "string" && extra.id.trim() !== "") {
            errors.push({ path: `${btnPath}.custom_id`, code: "link_button_has_custom_id" });
          }
          const url = button.url.trim();
          if (!url || !isHttpUrl(url)) {
            errors.push({ path: `${btnPath}.url`, code: "invalid_button_url" });
          } else if (charLength(url) > DISCORD_LIMITS.MAX_BUTTON_URL_LEN) {
            errors.push({
              path: `${btnPath}.url`,
              code: "button_url_too_long",
              value: DISCORD_LIMITS.MAX_BUTTON_URL_LEN,
            });
          }
        }
      });
      return;
    }

    const compPath = `${rowPath}.components[0]`;
    checkCustomId(row.id, `${compPath}.custom_id`, seenIds, errors);

    if (
      row.placeholder &&
      charLength(row.placeholder) > DISCORD_LIMITS.MAX_SELECT_PLACEHOLDER_LEN
    ) {
      errors.push({
        path: `${compPath}.placeholder`,
        code: "select_placeholder_too_long",
        value: DISCORD_LIMITS.MAX_SELECT_PLACEHOLDER_LEN,
      });
    }

    if (row.type === "select_menu") {
      if (row.options.length === 0) {
        errors.push({ path: `${compPath}.options`, code: "missing_select_options" });
      } else if (row.options.length > DISCORD_LIMITS.MAX_SELECT_OPTIONS) {
        errors.push({
          path: `${compPath}.options`,
          code: "too_many_select_options",
          value: DISCORD_LIMITS.MAX_SELECT_OPTIONS,
        });
      }

      const { max } = validateSelectBounds(
        compPath,
        row.min_values,
        row.max_values,
        row.options.length,
        true,
        errors,
      );

      const seenValues = new Set<string>();
      let defaults = 0;
      row.options.forEach((option, optIndex) => {
        const optPath = `${compPath}.options[${optIndex}]`;
        if (!option.label.trim()) {
          errors.push({ path: `${optPath}.label`, code: "option_label_missing" });
        } else if (charLength(option.label) > DISCORD_LIMITS.MAX_SELECT_OPTION_LABEL_LEN) {
          errors.push({
            path: `${optPath}.label`,
            code: "option_label_too_long",
            value: DISCORD_LIMITS.MAX_SELECT_OPTION_LABEL_LEN,
          });
        }
        const value = option.value.trim();
        if (!value) {
          errors.push({ path: `${optPath}.value`, code: "option_value_missing" });
        } else {
          if (charLength(value) > DISCORD_LIMITS.MAX_SELECT_OPTION_VALUE_LEN) {
            errors.push({
              path: `${optPath}.value`,
              code: "option_value_too_long",
              value: DISCORD_LIMITS.MAX_SELECT_OPTION_VALUE_LEN,
            });
          }
          if (seenValues.has(value)) {
            errors.push({
              path: `${optPath}.value`,
              code: "duplicate_option_value",
              value,
            });
          } else {
            seenValues.add(value);
          }
        }
        if (
          option.description &&
          charLength(option.description) > DISCORD_LIMITS.MAX_SELECT_OPTION_DESCRIPTION_LEN
        ) {
          errors.push({
            path: `${optPath}.description`,
            code: "option_description_too_long",
            value: DISCORD_LIMITS.MAX_SELECT_OPTION_DESCRIPTION_LEN,
          });
        }
        if (option.default) {
          defaults += 1;
        }
      });

      if (defaults > max) {
        errors.push({
          path: `${compPath}.options`,
          code: "too_many_default_options",
          value: max,
        });
      }
      return;
    }

    validateSelectBounds(
      compPath,
      row.min_values,
      row.max_values,
      DISCORD_LIMITS.MAX_SELECT_OPTIONS,
      false,
      errors,
    );
    if (row.kind !== "channel" && row.channel_types && row.channel_types.length > 0) {
      errors.push({ path: `${compPath}.channel_types`, code: "channel_types_not_allowed" });
    }
  });

  return errors;
}

/** Exports component rows to Discord's `components` array JSON. */
export function exportComponentRowsJson(rows: ActionRowSpec[]): DiscordActionRowJson[] {
  return componentRowsToJson(rows);
}

/**
 * Parses pasted Discord components JSON: an array of action rows, a message object with
 * `components`, or a single action row. Returns normalized rows plus any structural errors
 * found in the raw input (such as a `custom_id` on a link button or `url` on an action button).
 */
export function parseComponentsJson(source: string): {
  content?: string;
  rows: ActionRowSpec[];
  errors: ComponentValidationError[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new ComponentsJsonError("invalid_json");
  }

  let rawRows: unknown[];
  let content: string | undefined;

  if (Array.isArray(parsed)) {
    rawRows = parsed;
  } else if (isRecord(parsed) && Array.isArray(parsed.components)) {
    if (parsed.type === 1) {
      rawRows = [parsed];
    } else {
      rawRows = parsed.components;
      if (typeof parsed.content === "string") {
        content = parsed.content;
      }
    }
  } else {
    throw new ComponentsJsonError("not_components");
  }

  const rawErrors: ComponentValidationError[] = [];
  rawRows.forEach((rawRow, rowIndex) => {
    const rowPath = `components[${rowIndex}]`;
    if (!isRecord(rawRow) || !Array.isArray(rawRow.components)) {
      rawErrors.push({ path: rowPath, code: "empty_row" });
      return;
    }
    const items = rawRow.components.filter(isRecord);
    if (items.length === 0) {
      rawErrors.push({ path: rowPath, code: "empty_row" });
      return;
    }
    const hasSelect = items.some(
      (c) => typeof c.type === "number" && [3, 5, 6, 7, 8].includes(c.type),
    );
    const hasButton = items.some((c) => c.type === 2);
    if (hasSelect && items.length > 1) {
      rawErrors.push({ path: `${rowPath}.components`, code: "mixed_row_components" });
    }
    items.forEach((comp, compIndex) => {
      const compPath = `${rowPath}.components[${compIndex}]`;
      if (comp.type === 2) {
        if (comp.style === 5) {
          if (typeof comp.custom_id === "string" && comp.custom_id.trim() !== "") {
            rawErrors.push({ path: `${compPath}.custom_id`, code: "link_button_has_custom_id" });
          }
          if (typeof comp.url !== "string" || !comp.url.trim()) {
            rawErrors.push({ path: `${compPath}.url`, code: "invalid_button_url" });
          }
        } else if (typeof comp.style === "number" && [1, 2, 3, 4].includes(comp.style)) {
          if (typeof comp.url === "string" && comp.url.trim() !== "") {
            rawErrors.push({ path: `${compPath}.url`, code: "action_button_has_url" });
          }
          if (typeof comp.custom_id !== "string" || !comp.custom_id.trim()) {
            rawErrors.push({ path: `${compPath}.custom_id`, code: "missing_custom_id" });
          }
        } else {
          rawErrors.push({ path: compPath, code: "unsupported_component" });
        }
      } else if (typeof comp.type === "number" && [3, 5, 6, 7, 8].includes(comp.type)) {
        if (typeof comp.custom_id !== "string" || !comp.custom_id.trim()) {
          rawErrors.push({ path: `${compPath}.custom_id`, code: "missing_custom_id" });
        }
        if (comp.type !== 8 && Array.isArray(comp.channel_types) && comp.channel_types.length > 0) {
          rawErrors.push({ path: `${compPath}.channel_types`, code: "channel_types_not_allowed" });
        }
      } else {
        rawErrors.push({ path: compPath, code: "unsupported_component" });
      }
    });
    if (hasButton && !hasSelect && items.length > DISCORD_LIMITS.MAX_ROW_BUTTONS) {
      rawErrors.push({
        path: `${rowPath}.components`,
        code: "too_many_buttons",
        value: DISCORD_LIMITS.MAX_ROW_BUTTONS,
      });
    }
  });

  const rows = componentRowsFromJson(rawRows);
  const errors = [...rawErrors, ...validateComponentRows(rows)];
  const deduped: ComponentValidationError[] = [];
  const seenKeys = new Set<string>();
  for (const err of errors) {
    const key = `${err.path}:${err.code}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      deduped.push(err);
    }
  }
  return { content, rows, errors: deduped };
}

function isButtonSpec(value: unknown): value is ButtonSpec {
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value.disabled !== "boolean") {
    return false;
  }
  if (value.label !== undefined && typeof value.label !== "string") {
    return false;
  }
  if (value.emoji !== undefined && typeof value.emoji !== "string") {
    return false;
  }
  if (value.type === "action") {
    return (
      typeof value.id === "string" &&
      typeof value.style === "string" &&
      VALID_BUTTON_STYLES.has(value.style)
    );
  }
  if (value.type === "link") {
    return typeof value.url === "string";
  }
  return false;
}

function isSelectOption(value: unknown): value is SelectOption {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.label === "string" &&
    typeof value.value === "string" &&
    typeof value.default === "boolean" &&
    (value.description === undefined || typeof value.description === "string") &&
    (value.emoji === undefined || typeof value.emoji === "string")
  );
}

/** Type guard for a pending components import read from session storage. */
export function isPendingComponentsSpec(value: unknown): value is PendingComponentsSpec {
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value.content !== "string" || !Array.isArray(value.rows)) {
    return false;
  }
  return value.rows.every((row) => {
    if (!isRecord(row)) {
      return false;
    }
    if (row.type === "buttons") {
      return Array.isArray(row.buttons) && row.buttons.every(isButtonSpec);
    }
    if (row.type === "select_menu") {
      return (
        typeof row.id === "string" &&
        typeof row.disabled === "boolean" &&
        (row.placeholder === undefined || typeof row.placeholder === "string") &&
        (row.min_values === undefined || typeof row.min_values === "number") &&
        (row.max_values === undefined || typeof row.max_values === "number") &&
        Array.isArray(row.options) &&
        row.options.every(isSelectOption)
      );
    }
    if (row.type === "entity_select_menu") {
      return (
        typeof row.id === "string" &&
        typeof row.kind === "string" &&
        VALID_ENTITY_KINDS.has(row.kind as EntitySelectKind) &&
        typeof row.disabled === "boolean" &&
        (row.placeholder === undefined || typeof row.placeholder === "string") &&
        (row.min_values === undefined || typeof row.min_values === "number") &&
        (row.max_values === undefined || typeof row.max_values === "number") &&
        (row.channel_types === undefined ||
          (Array.isArray(row.channel_types) &&
            row.channel_types.every(
              (ch) => typeof ch === "string" && VALID_CHANNEL_FILTERS.has(ch as ChannelFilter),
            )))
      );
    }
    return false;
  });
}

export type ComponentEditorAdjustment = "min_values_zero" | "multiple_channel_types";

/** Notes any Discord-only component details adjusted when converted to Disblock blocks. */
export function componentEditorAdjustments(rows: ActionRowSpec[]): ComponentEditorAdjustment[] {
  const notes = new Set<ComponentEditorAdjustment>();
  for (const row of rows) {
    if (row.type === "select_menu" || row.type === "entity_select_menu") {
      if (row.min_values === 0) {
        notes.add("min_values_zero");
      }
    }
    if (row.type === "entity_select_menu" && row.channel_types && row.channel_types.length > 1) {
      notes.add("multiple_channel_types");
    }
  }
  return [...notes];
}
