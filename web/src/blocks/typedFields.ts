/**
 * The fields values are typed or set in on a block. Each kind looks like what it takes: a text,
 * a number, a switch, or a list to choose from; an empty one says what goes in it.
 */
import * as Blockly from "blockly";
import type { Locale } from "../i18n/locales.ts";
import { type DiscordSymbol, readSymbol } from "./discordSymbols.ts";
import { openFieldSession } from "./fieldSessions.ts";
import { withDecimalPoint } from "./typedValue.ts";

export interface FieldTypedTextConfig extends Blockly.FieldTextInputFromJsonConfig {
  /** What an empty field shows. */
  hint?: string;
  /** What the field names on Discord, read from a pasted mention or link. */
  symbol?: DiscordSymbol;
}

/** A one-line text that says what it expects while it is empty. */
export class FieldTypedText extends Blockly.FieldTextInput {
  private readonly hint: string;
  protected readonly symbol: DiscordSymbol | null;

  constructor(
    value?: string,
    validator?: Blockly.FieldTextInputValidator,
    config?: FieldTypedTextConfig,
  ) {
    super(value, validator, config);
    this.hint = config?.hint ?? "";
    this.symbol = config?.symbol ?? null;
  }

  static override fromJson(options: FieldTypedTextConfig): FieldTypedText {
    return new this(options.text, undefined, options);
  }

  protected override doClassValidation_(typed: string): string | null {
    const value = super.doClassValidation_(typed);
    return value !== null && this.symbol ? readSymbol(this.symbol, value) : value;
  }

  protected override getDisplayText_(): string {
    return super.getDisplayText_() || this.hint.replaceAll(" ", Blockly.Field.NBSP);
  }

  protected override render_(): void {
    super.render_();
    this.fieldGroup_?.classList.toggle("field-hint", this.getText() === "");
  }

  protected override showEditor_(event?: Event, quietInput?: boolean): void {
    super.showEditor_(event, quietInput);
    const block = this.getSourceBlock();
    // On phones, Blockly asks for the text in a dialog of its own instead.
    if (block && this.htmlInput_ instanceof HTMLInputElement) {
      this.htmlInput_.placeholder = this.hint;
      this.openHelp_(block, this.htmlInput_);
    }
  }

  /** Opens what helps to type in the field, below it. */
  protected openHelp_(block: Blockly.Block, input: HTMLInputElement): void {
    if (this.symbol === "emoji") {
      openFieldSession(
        {
          kind: "emoji",
          container: document.createElement("div"),
          field: this,
          block,
          input,
          pick: (emoji) => this.pick_(emoji),
        },
        false,
      );
    }
  }

  /**
   * Takes a value chosen in the help, which ends the edit. The help closes at once: while it
   * fades out, Blockly takes a click on the field as one to close it.
   */
  protected pick_(value: string): void {
    this.setEditorValue_(value);
    Blockly.WidgetDiv.hideIfOwner(this);
    Blockly.DropDownDiv.hideIfOwner(this, true);
  }
}

/** Room for the round ends of a number: a single figure would make it an upright oval. */
const NUMBER_PADDING = 13;

interface FieldOptionalNumberConfig extends FieldTypedTextConfig {
  locale?: Locale;
}

/** A number that can be left out, kept as it is written so that no digit is lost. */
export class FieldOptionalNumber extends FieldTypedText {
  /**
   * Unset while the base constructor validates the starting value, which is stored with a
   * decimal point, as English writes it.
   */
  private readonly locale: Locale | undefined;

  constructor(config: FieldOptionalNumberConfig) {
    super(config.text ?? "", undefined, config);
    this.locale = config.locale ?? "en";
  }

  static override fromJson(options: FieldOptionalNumberConfig): FieldOptionalNumber {
    return new FieldOptionalNumber(options);
  }

  override initView(): void {
    super.initView();
    this.fieldGroup_?.classList.add("number-field");
  }

  protected override updateSize_(): void {
    super.updateSize_(NUMBER_PADDING);
  }

  protected override doClassValidation_(typed: string): string | null {
    const written = withDecimalPoint(typed, this.locale ?? "en")
      .replaceAll(",", "")
      .trim();
    return written === "" || /^-?\d+(\.\d+)?$/.test(written) ? written : null;
  }
}

interface FieldLocalNumberConfig extends Blockly.FieldNumberFromJsonConfig {
  locale?: Locale;
}

/** A number, typed with the decimal separator of the app's language. */
export class FieldLocalNumber extends Blockly.FieldNumber {
  /** Unset while the base constructor validates the starting value, a number. */
  private readonly locale: Locale | undefined;

  constructor(config: FieldLocalNumberConfig) {
    super(config.value, undefined, undefined, undefined, undefined, config);
    this.locale = config.locale ?? "en";
  }

  static override fromJson(options: Blockly.FieldNumberFromJsonConfig): FieldLocalNumber {
    return new FieldLocalNumber(options);
  }

  override initView(): void {
    super.initView();
    this.fieldGroup_?.classList.add("number-field");
  }

  protected override updateSize_(): void {
    super.updateSize_(NUMBER_PADDING);
  }

  protected override doClassValidation_(typed?: string | number): number | null {
    return super.doClassValidation_(
      typeof typed === "string" ? withDecimalPoint(typed, this.locale ?? "en") : typed,
    );
  }
}

const SWITCH_WIDTH = 34;
const SWITCH_HEIGHT = 20;
const KNOB_INSET = SWITCH_HEIGHT / 2;

/** Yes or no, drawn as a switch: a box with a tick looked like a small field to type in. */
export class FieldSwitch extends Blockly.FieldCheckbox {
  private knob: SVGCircleElement | null = null;

  static override fromJson(options: Blockly.FieldCheckboxFromJsonConfig): FieldSwitch {
    return new FieldSwitch(options.checked, undefined, options);
  }

  override initView(): void {
    const group = this.fieldGroup_;
    if (!group) {
      return;
    }
    group.classList.add("blocklyField", "switch-field");
    Blockly.utils.dom.createSvgElement(
      Blockly.utils.Svg.RECT,
      { width: SWITCH_WIDTH, height: SWITCH_HEIGHT, rx: SWITCH_HEIGHT / 2 },
      group,
    );
    this.knob = Blockly.utils.dom.createSvgElement(
      Blockly.utils.Svg.CIRCLE,
      { r: SWITCH_HEIGHT / 2 - 3, cy: SWITCH_HEIGHT / 2 },
      group,
    );
    this.recomputeAriaContext();
  }

  override render_(): void {
    const on = this.getValueBoolean() === true;
    this.fieldGroup_?.classList.toggle("is-on", on);
    this.knob?.setAttribute("cx", String(on ? SWITCH_WIDTH - KNOB_INSET : KNOB_INSET));
    this.size_ = new Blockly.utils.Size(SWITCH_WIDTH, SWITCH_HEIGHT);
  }
}

let registered = false;

export function registerTypedFields(): void {
  if (registered) {
    return;
  }
  registered = true;
  Blockly.fieldRegistry.register("field_typed_text", FieldTypedText);
  Blockly.fieldRegistry.register("field_optional_number", FieldOptionalNumber);
  Blockly.fieldRegistry.register("field_local_number", FieldLocalNumber);
  Blockly.fieldRegistry.register("field_switch", FieldSwitch);
}
