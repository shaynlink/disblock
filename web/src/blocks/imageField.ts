/** The address of an image: on the web, or one of the account's Cloud shown by its name. */
import * as Blockly from "blockly";
import { type Pair, pairText } from "../i18n/catalog.ts";
import type { Locale } from "../i18n/locales.ts";
import { mediaId } from "../lib/media.ts";
import { knownMediaName, loadMediaName } from "../lib/mediaNames.ts";
import { openFieldSession } from "./fieldSessions.ts";
import { FieldTypedText, type FieldTypedTextConfig } from "./typedFields.ts";

const UNNAMED = { en: "Cloud image", fr: "image du Cloud" } as const satisfies Pair;
const MISSING = { en: "deleted image", fr: "image supprimée" } as const satisfies Pair;

interface FieldImageConfig extends FieldTypedTextConfig {
  locale?: Locale;
}

export class FieldImage extends FieldTypedText {
  private readonly locale: Locale;

  constructor(
    value?: string,
    validator?: Blockly.FieldTextInputValidator,
    config?: FieldImageConfig,
  ) {
    super(value, validator, config);
    this.locale = config?.locale ?? "en";
  }

  static override fromJson(options: FieldImageConfig): FieldImage {
    return new FieldImage(options.text, undefined, options);
  }

  protected override getText_(): string | null {
    // While it is typed, the field shows the address itself.
    const typed = super.getText_();
    if (typed !== null) {
      return typed;
    }
    const id = mediaId(String(this.getValue() ?? ""));
    if (id === null) {
      return null;
    }
    const name = knownMediaName(id);
    return name ?? pairText(name === null ? MISSING : UNNAMED, this.locale);
  }

  protected override render_(): void {
    super.render_();
    const id = mediaId(String(this.getValue() ?? ""));
    if (id !== null && knownMediaName(id) === undefined) {
      loadMediaName(id).then(
        () => {
          if (this.getSourceBlock() && !this.getSourceBlock()?.isDisposed()) {
            this.forceRerender();
          }
        },
        () => {
          // The server did not answer: the field keeps its general name.
        },
      );
    }
  }

  protected override openHelp_(block: Blockly.Block, input: HTMLInputElement): void {
    this.forceRerender();
    this.resizeEditor_();
    openFieldSession(
      {
        kind: "image",
        container: document.createElement("div"),
        field: this,
        block,
        input,
        close: () => {
          Blockly.WidgetDiv.hideIfOwner(this);
          Blockly.DropDownDiv.hideIfOwner(this, true);
        },
      },
      false,
    );
  }
}

export function registerImageField(): void {
  Blockly.fieldRegistry.register("field_image_address", FieldImage);
}
