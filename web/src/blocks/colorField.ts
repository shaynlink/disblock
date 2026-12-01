import * as Blockly from "blockly";

const PRESET_COLORS = [
  "#5865F2",
  "#57F287",
  "#FEE75C",
  "#EB459E",
  "#ED4245",
  "#3B82F6",
  "#F59E0B",
  "#99AAB5",
];

function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return null;
}

/**
 * Hex color text field with a live color swatch and preset Discord colors in
 * Blockly's dropdown. Stores plain `#RRGGBB` strings (or `""` when cleared).
 */
export class FieldColorHex extends Blockly.FieldTextInput {
  constructor(value?: string, validator?: Blockly.FieldTextInputValidator) {
    super(value, validator);
  }

  static override fromJson(options: Blockly.FieldTextInputFromJsonConfig): FieldColorHex {
    return new FieldColorHex(options.text);
  }

  protected override getText_(): string {
    const value = String(this.getValue() ?? "");
    return value;
  }

  protected override showEditor_(e?: Event, quietInput?: boolean): void {
    super.showEditor_(e, quietInput);
    if (typeof document === "undefined" || !this.htmlInput_) {
      return;
    }

    const content = Blockly.DropDownDiv.getContentDiv();
    const wrapper = document.createElement("div");
    wrapper.className = "disblock-color-picker";
    wrapper.style.cssText =
      "min-width: 220px; padding: 8px; font-family: Inter Variable, system-ui, sans-serif; font-size: 12px; color: #171717; background: #ffffff;";

    const pickerRow = document.createElement("div");
    pickerRow.style.cssText =
      "display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px;";

    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.value = normalizeHex(String(this.getValue() ?? "")) ?? "#5865F2";
    colorInput.style.cssText = "width: 36px; height: 26px; padding: 0; border: 0; cursor: pointer;";
    colorInput.addEventListener("input", () => {
      this.applyHex(colorInput.value.toUpperCase());
    });

    const label = document.createElement("span");
    label.textContent = "Pick color";
    label.style.cssText = "font-size: 11px; color: #52525b; flex: 1;";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.textContent = "Clear";
    clearBtn.style.cssText =
      "padding: 2px 6px; border-radius: 4px; border: 1px solid #d4d4d8; background: #f4f4f5; color: #18181b; font-size: 11px; cursor: pointer;";
    clearBtn.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.applyHex("");
      Blockly.DropDownDiv.hideIfOwner(this);
    });

    pickerRow.append(colorInput, label, clearBtn);
    wrapper.appendChild(pickerRow);

    const swatches = document.createElement("div");
    swatches.style.cssText = "display: flex; flex-wrap: wrap; gap: 6px;";
    for (const hex of PRESET_COLORS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.title = hex;
      btn.style.cssText = `width: 22px; height: 22px; border-radius: 9999px; border: 1px solid rgba(0,0,0,0.18); background: ${hex}; cursor: pointer;`;
      btn.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.applyHex(hex);
        Blockly.DropDownDiv.hideIfOwner(this);
      });
      swatches.appendChild(btn);
    }
    wrapper.appendChild(swatches);

    content.innerHTML = "";
    content.appendChild(wrapper);
    Blockly.DropDownDiv.setColour("#ffffff", "#e4e4e7");
    Blockly.DropDownDiv.showPositionedByField(this, () => {
      content.innerHTML = "";
    });
  }

  private applyHex(next: string): void {
    this.setValue(next);
    if (this.htmlInput_) {
      this.htmlInput_.value = next;
    }
  }
}

let registered = false;

export function registerColorField(): void {
  if (registered) {
    return;
  }
  registered = true;
  try {
    Blockly.fieldRegistry.register("field_hex_color", FieldColorHex);
  } catch {
    // Ignore duplicate registration across hot reloads or parallel test suites.
  }
}
