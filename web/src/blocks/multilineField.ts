import * as Blockly from "blockly";
import { hasFieldHost, openFieldSession } from "./fieldSessions.ts";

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

/** A text of several lines. Clicking it opens the text editor, drawn by the editor page. */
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

  protected override showEditor_(): void {
    const block = this.getSourceBlock();
    if (!block || !hasFieldHost()) {
      return;
    }
    const initial = this.getValue();
    const session = Blockly.utils.idGenerator.genUid();
    const change = (text: string | null) => {
      const outer = Blockly.Events.getGroup();
      Blockly.Events.setGroup(session);
      this.setValue(text);
      Blockly.Events.setGroup(outer);
    };
    const close = () => {
      Blockly.DropDownDiv.hideIfOwner(this);
    };
    openFieldSession(
      {
        kind: "text",
        container: document.createElement("div"),
        field: this,
        block,
        maxLength: this.maxLength,
        change,
        close,
        cancel: () => {
          change(initial);
          close();
        },
      },
      true,
    );
  }
}

/** A one-line text, typed on the block, that can hold variables. */
export class FieldTemplateText extends Blockly.FieldTextInput {
  static override fromJson(options: Blockly.FieldTextInputFromJsonConfig): FieldTemplateText {
    return new FieldTemplateText(options.text, undefined, options);
  }

  protected override showEditor_(event?: Event, quietInput?: boolean): void {
    super.showEditor_(event, quietInput);
    const block = this.getSourceBlock();
    // On phones, Blockly asks for the text in a dialog of its own instead.
    if (!block || !(this.htmlInput_ instanceof HTMLInputElement)) {
      return;
    }
    openFieldSession(
      {
        kind: "inline",
        container: document.createElement("div"),
        field: this,
        block,
        input: this.htmlInput_,
      },
      false,
    );
  }
}

let registered = false;

/** Registers the text fields idempotently with Blockly. */
export function registerTextFields(): void {
  if (registered) {
    return;
  }
  registered = true;
  Blockly.fieldRegistry.register("field_multiline_text", FieldMultilineText);
  Blockly.fieldRegistry.register("field_template_text", FieldTemplateText);
}
