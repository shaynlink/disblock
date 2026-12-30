/** The languages a command is translated into, on its block. Clicking it opens the translations. */
import * as Blockly from "blockly";
import type { Locale } from "../i18n/locales.ts";
import { TRANSLATIONS_SUMMARY_EXTENSION } from "./definitions/shared.ts";
import {
  commandBlockTexts,
  countMissing,
  languageName,
  registerTranslations,
  targetLocales,
} from "./translations.ts";
import { sayIn } from "../lib/say.ts";

const SHOWN_LANGUAGES = 2;

/** The words of the translations field, in a language. */
function fieldWords(locale: Locale): { add: string; missing: (count: number) => string } {
  const say = sayIn(locale);
  return {
    add: say("add…", "ajouter…"),
    missing: (count) => say("{count} missing", "{count} à traduire", { count }),
  };
}

/** "French, German +1 · 3 missing", or an invitation to add a language. */
export function translationsSummary(block: Blockly.Block, appLocale: Locale): string {
  const words = fieldWords(appLocale);
  const texts = commandBlockTexts(block);
  const locales = targetLocales(block.workspace, texts);
  if (locales.length === 0) {
    return words.add;
  }
  const names = locales
    .slice(0, SHOWN_LANGUAGES)
    .map((locale) => languageName(locale, appLocale))
    .join(", ");
  const more = locales.length > SHOWN_LANGUAGES ? ` +${locales.length - SHOWN_LANGUAGES}` : "";
  const missing = locales.reduce((total, locale) => total + countMissing(texts, locale), 0);
  return `${names}${more}${missing > 0 ? ` · ${words.missing(missing)}` : ""}`;
}

type Host = (blockId: string) => void;

let host: Host | null = null;

/** Sets who shows a command's translations, until the returned function is called. */
export function hostTranslations(next: Host): () => void {
  host = next;
  return () => {
    if (host === next) {
      host = null;
    }
  };
}

interface FieldTranslationsConfig extends Blockly.FieldConfig {
  locale: Locale;
}

export class FieldTranslations extends Blockly.Field<string> {
  /** What it shows is read from the blocks, so it has nothing to save. */
  override EDITABLE = false;
  override SERIALIZABLE = false;
  private readonly locale: Locale;
  private shown: string | null = null;

  constructor(config: FieldTranslationsConfig) {
    super(fieldWords(config.locale).add, null, config);
    this.locale = config.locale;
  }

  static override fromJson(options: Blockly.FieldConfig): FieldTranslations {
    return new FieldTranslations(options as FieldTranslationsConfig);
  }

  override initView(): void {
    super.initView();
    if (this.fieldGroup_) {
      Blockly.utils.dom.addClass(this.fieldGroup_, "translations-field");
    }
  }

  protected override getText_(): string {
    const block = this.getSourceBlock();
    return block ? translationsSummary(block, this.locale) : fieldWords(this.locale).add;
  }

  protected override render_(): void {
    this.shown = this.getText_();
    super.render_();
  }

  /** Draws the summary again when the command, or one of its options, changed it. */
  refresh(): void {
    if (this.shown !== null && this.shown !== this.getText_()) {
      this.forceRerender();
    }
  }

  protected override showEditor_(): void {
    const block = this.getSourceBlock();
    if (block) {
      host?.(block.id);
    }
  }
}

let registered = false;

export function registerTranslationsField(): void {
  if (registered) {
    return;
  }
  registered = true;
  registerTranslations();
  Blockly.fieldRegistry.register("field_translations", FieldTranslations);
  Blockly.Extensions.register(TRANSLATIONS_SUMMARY_EXTENSION, function (this: Blockly.Block) {
    this.setOnChange((event) => {
      const field = this.getField("TRANSLATIONS");
      if (!event.isUiEvent && field instanceof FieldTranslations) {
        field.refresh();
      }
    });
  });
}
