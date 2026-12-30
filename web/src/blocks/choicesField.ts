/** A list of predefined values, picked instead of typed, and kept separated by commas. */
import * as Blockly from "blockly";
import type { Locale } from "../i18n/locales.ts";
import { type ChoiceList, hasFieldHost, openFieldSession } from "./fieldSessions.ts";
import { type Pair, pairText } from "../i18n/catalog.ts";

export interface FieldChoice {
  value: string;
  label: Pair;
  /** What tells more about it, such as a file's MIME type. */
  detail: string | null;
}

const choice = (value: string, en: string, fr: string, detail: string | null = null) => ({
  value,
  label: { en, fr },
  detail,
});

/** Discord filters files by family or by extension, not by MIME type. */
export const FIELD_CHOICES: Readonly<Record<ChoiceList, readonly FieldChoice[]>> = {
  channelTypes: [
    choice("text", "Text", "Textuel"),
    choice("voice", "Voice", "Vocal"),
    choice("announcement", "Announcement", "Annonces"),
    choice("forum", "Forum", "Forum"),
    choice("stage", "Stage", "Conférence"),
    choice("category", "Category", "Catégorie"),
    choice("media", "Media", "Média"),
  ],
  fileTypes: [
    choice("image", "Images", "Images", "image/*"),
    choice("video", "Videos", "Vidéos", "video/*"),
    choice("audio", "Audio", "Audio", "audio/*"),
    choice(".pdf", "PDF", "PDF", "application/pdf"),
    choice(".txt", "Plain text", "Texte brut", "text/plain"),
    choice(".csv", "CSV table", "Tableau CSV", "text/csv"),
    choice(".json", "JSON", "JSON", "application/json"),
    choice(".zip", "ZIP archive", "Archive ZIP", "application/zip"),
    choice(
      ".docx",
      "Word document",
      "Document Word",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ),
    choice(
      ".xlsx",
      "Excel workbook",
      "Classeur Excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ),
    choice(".png", "PNG image", "Image PNG", "image/png"),
    choice(".jpg", "JPEG image", "Image JPEG", "image/jpeg"),
    choice(".gif", "GIF image", "Image GIF", "image/gif"),
    choice(".webp", "WebP image", "Image WebP", "image/webp"),
    choice(".mp4", "MP4 video", "Vidéo MP4", "video/mp4"),
    choice(".mp3", "MP3 audio", "Audio MP3", "audio/mpeg"),
  ],
};

/** What the blocks that once offered a single choice saved for none. */
const NO_CHOICE = "any";

const ANY: Pair = { en: "any", fr: "tous" };

/** The filter Discord takes for a file type typed as `pdf`, `.pdf`, `image/*` or a MIME type. */
export function fileTypeOf(typed: string): string | null {
  const text = typed.trim().toLowerCase();
  const family = /^(image|video|audio)(\/\*)?$/.exec(text)?.[1];
  if (family) {
    return family;
  }
  if (text.includes("/")) {
    return FIELD_CHOICES.fileTypes.find(({ detail }) => detail === text)?.value ?? null;
  }
  const extension = /^(?:\*?\.)?([a-z0-9]+(?:[._+-][a-z0-9]+)*)$/.exec(text)?.[1];
  return extension ? `.${extension}` : null;
}

export function splitChoices(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export interface FieldChoicesConfig extends Blockly.FieldConfig {
  text?: string;
  list?: ChoiceList;
  locale?: Locale;
}

export class FieldChoices extends Blockly.Field<string> {
  override SERIALIZABLE = true;
  readonly list: ChoiceList;
  private readonly locale: Locale;

  constructor(config: FieldChoicesConfig) {
    super(Blockly.Field.SKIP_SETUP);
    this.list = config.list ?? "channelTypes";
    this.locale = config.locale ?? "en";
    this.configure_(config);
    this.setValue(config.text ?? "");
  }

  static override fromJson(options: Blockly.FieldConfig): FieldChoices {
    return new FieldChoices(options);
  }

  /** What the list does not know stays in the value, for validation to name it. */
  protected override doClassValidation_(value: string): string {
    const entries = splitChoices(value)
      .filter((entry) => entry !== NO_CHOICE)
      .map((entry) => (this.list === "fileTypes" ? (fileTypeOf(entry) ?? entry) : entry));
    return [...new Set(entries)].join(", ");
  }

  override initView(): void {
    super.initView();
    this.fieldGroup_?.classList.add("choices-field");
  }

  protected override getText_(): string {
    const labels = splitChoices(this.getValue() ?? "").map((value) => {
      const label = FIELD_CHOICES[this.list].find((entry) => entry.value === value)?.label;
      return label ? pairText(label, this.locale) : value;
    });
    return labels.join(", ") || pairText(ANY, this.locale);
  }

  protected override getDisplayText_(): string {
    return `${super.getDisplayText_()}${Blockly.Field.NBSP}▾`;
  }

  protected override showEditor_(): void {
    const block = this.getSourceBlock();
    if (!block || !hasFieldHost()) {
      return;
    }
    openFieldSession(
      {
        kind: "choices",
        container: document.createElement("div"),
        field: this,
        block,
        list: this.list,
        change: (values) => this.setValue(values.join(", ")),
        close: () => {
          Blockly.DropDownDiv.hideIfOwner(this, true);
        },
      },
      true,
    );
  }
}

let registered = false;

export function registerChoicesField(): void {
  if (registered) {
    return;
  }
  registered = true;
  Blockly.fieldRegistry.register("field_choices", FieldChoices);
}
