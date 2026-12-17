import * as Blockly from "blockly";
import { openFieldSession } from "./fieldSessions.ts";
import { FieldTypedText, type FieldTypedTextConfig } from "./typedFields.ts";

/** Discord's own colours, then a few common ones. */
export const PRESET_COLOURS: readonly string[] = [
  "#5865F2",
  "#57F287",
  "#FEE75C",
  "#EB459E",
  "#ED4245",
  "#3B82F6",
  "#F59E0B",
  "#99AAB5",
];

/** The `#RRGGBB` written as `#rgb`, `rrggbb` or `#rrggbb`, or null for anything else. */
export function readHexColour(typed: string): string | null {
  const digits = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(typed.trim())?.[1];
  if (!digits) {
    return null;
  }
  return `#${digits.length === 3 ? digits.replace(/./g, "$&$&") : digits}`;
}

/** Black or white, whichever reads better on the colour. */
function inkOn(colour: string): string {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));
  return red * 0.299 + green * 0.587 + blue * 0.114 > 150 ? "#151713" : "#ffffff";
}

/** A `#RRGGBB` colour or nothing, typed on the block or picked below it, and painted with it. */
export class FieldColorHex extends FieldTypedText {
  static override fromJson(options: FieldTypedTextConfig): FieldColorHex {
    return new FieldColorHex(options.text, undefined, options);
  }

  protected override doClassValidation_(typed: string): string | null {
    const value = super.doClassValidation_(typed);
    return value === null ? null : (readHexColour(value) ?? value);
  }

  protected override render_(): void {
    super.render_();
    const colour = readHexColour(String(this.getValue() ?? ""));
    if (this.borderRect_) {
      this.borderRect_.style.fill = colour ?? "";
    }
    if (this.textElement_) {
      this.textElement_.style.fill = colour ? inkOn(colour) : "";
    }
  }

  protected override openHelp_(block: Blockly.Block, input: HTMLInputElement): void {
    openFieldSession(
      {
        kind: "colour",
        container: document.createElement("div"),
        field: this,
        block,
        input,
        change: (colour) => this.setEditorValue_(colour),
        close: () => {
          Blockly.WidgetDiv.hideIfOwner(this);
          Blockly.DropDownDiv.hideIfOwner(this, true);
        },
      },
      false,
    );
  }
}

let registered = false;

export function registerColorField(): void {
  if (registered) {
    return;
  }
  registered = true;
  Blockly.fieldRegistry.register("field_hex_color", FieldColorHex);
}
