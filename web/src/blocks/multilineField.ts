import * as Blockly from "blockly";

const QUICK_PLACEHOLDERS = [
  "{user}",
  "{user.name}",
  "{channel}",
  "{created.channel}",
  "{option.NAME}",
  "{var:NAME}",
] as const;

interface FieldMultilineTextConfig extends Blockly.FieldTextInputFromJsonConfig {
  maxLength?: number;
}

/**
 * Formats a potentially multiline field value into a compact single-line block label
 * (`↵` replaces line breaks) so tall multi-paragraph texts do not blow up canvas layout.
 */
export function formatMultilinePreview(raw: string, maxChars = 48): string {
  const compact = raw.replace(/\r?\n/g, " ↵ ");
  if (compact.length <= maxChars) {
    return compact;
  }
  return `${compact.slice(0, Math.max(1, maxChars - 1))}…`;
}

/**
 * Multiline Discord text field using a DropDownDiv `<textarea>` editor with live
 * character counting and one-click placeholder chips, preserving raw `\n` newlines.
 */
export class FieldMultilineText extends Blockly.FieldTextInput {
  readonly maxLength: number;

  constructor(
    value?: string,
    validator?: Blockly.FieldTextInputValidator,
    config?: FieldMultilineTextConfig,
  ) {
    super(value, validator, config);
    this.maxLength = config?.maxLength ?? 2000;
  }

  static override fromJson(options: FieldMultilineTextConfig): FieldMultilineText {
    return new FieldMultilineText(options.text, undefined, options);
  }

  protected override getText_(): string {
    return formatMultilinePreview(String(this.getValue() ?? ""));
  }

  protected override showEditor_(_e?: Event, quietInput?: boolean): void {
    if (typeof document === "undefined") {
      return;
    }

    const content = Blockly.DropDownDiv.getContentDiv();
    const wrapper = document.createElement("div");
    wrapper.className = "disblock-multiline-editor";
    wrapper.style.cssText =
      "width: 320px; max-width: 82vw; padding: 10px; font-family: Inter Variable, system-ui, sans-serif; font-size: 12px; color: #171717; background: #ffffff;";

    const textarea = document.createElement("textarea");
    textarea.value = String(this.getValue() ?? "");
    textarea.rows = 5;
    textarea.spellcheck = true;
    textarea.style.cssText =
      "width: 100%; min-height: 96px; resize: vertical; padding: 8px; border-radius: 6px; border: 1px solid #d4d4d8; font-family: inherit; font-size: 12px; line-height: 1.45; color: #171717; background: #fafafa; outline: none; box-sizing: border-box;";

    const chipsRow = document.createElement("div");
    chipsRow.style.cssText = "display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px;";

    const footer = document.createElement("div");
    footer.style.cssText =
      "display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px;";

    const counter = document.createElement("span");
    counter.style.cssText = "font-size: 11px; font-variant-numeric: tabular-nums;";

    const updateCounter = () => {
      const len = textarea.value.length;
      counter.textContent = `${len} / ${this.maxLength}`;
      if (len > this.maxLength) {
        counter.style.color = "#dc2626";
        counter.style.fontWeight = "600";
      } else if (len >= Math.floor(this.maxLength * 0.85)) {
        counter.style.color = "#d97706";
        counter.style.fontWeight = "500";
      } else {
        counter.style.color = "#71717a";
        counter.style.fontWeight = "400";
      }
    };

    const commitValue = () => {
      this.setValue(textarea.value);
    };

    for (const token of QUICK_PLACEHOLDERS) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.textContent = token;
      chip.style.cssText =
        "padding: 2px 6px; border-radius: 4px; border: 1px solid #e4e4e7; background: #f4f4f5; color: #27272a; font-family: ui-monospace, monospace; font-size: 10px; cursor: pointer;";
      chip.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const start = textarea.selectionStart ?? textarea.value.length;
        const end = textarea.selectionEnd ?? start;
        const next = `${textarea.value.slice(0, start)}${token}${textarea.value.slice(end)}`;
        textarea.value = next;
        const nextCursor = start + token.length;
        textarea.setSelectionRange(nextCursor, nextCursor);
        textarea.focus();
        updateCounter();
        commitValue();
      });
      chipsRow.appendChild(chip);
    }

    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.textContent = "Done (⌘↵)";
    doneBtn.style.cssText =
      "padding: 4px 10px; border-radius: 5px; border: 0; background: #18181b; color: #ffffff; font-size: 11px; font-weight: 500; cursor: pointer;";
    doneBtn.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      commitValue();
      Blockly.DropDownDiv.hideIfOwner(this);
    });

    textarea.addEventListener("input", () => {
      updateCounter();
      commitValue();
    });

    const initialValue = textarea.value;
    textarea.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        commitValue();
        Blockly.DropDownDiv.hideIfOwner(this);
      } else if (event.key === "Escape") {
        event.preventDefault();
        this.setValue(initialValue);
        Blockly.DropDownDiv.hideIfOwner(this);
      }
      event.stopPropagation();
    });

    updateCounter();
    footer.append(counter, doneBtn);
    wrapper.append(textarea, chipsRow, footer);

    content.innerHTML = "";
    content.appendChild(wrapper);
    Blockly.DropDownDiv.setColour("#ffffff", "#e4e4e7");
    Blockly.DropDownDiv.showPositionedByField(this, () => {
      commitValue();
      content.innerHTML = "";
    });

    if (!quietInput) {
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      });
    }
  }
}

let registered = false;

/** Registers `field_multiline_text` idempotently with Blockly. */
export function registerMultilineField(): void {
  if (registered) {
    return;
  }
  registered = true;
  try {
    Blockly.fieldRegistry.register("field_multiline_text", FieldMultilineText);
  } catch {
    // Ignore duplicate registration across hot reloads or parallel test workers.
  }
}
