import type { PermissionGroup } from "../discord/permissions.ts";
import type { DiscordJsonError } from "../discord/discordJson.ts";
import type {
  ComponentEditorAdjustment,
  ComponentErrorCode,
  ComponentsJsonReadReason,
} from "../discord/components.ts";
import type {
  DroppedCommandEditorField,
  SlashCommandDraft,
  SlashCommandErrorCode,
  SlashCommandJsonReadReason,
  SlashOptionNodeKind,
} from "../discord/slashCommand.ts";
import type { SnowflakeSourceKind } from "../discord/snowflake.ts";
import type { EmbedDraftSpec, DiscordTimestampStyle } from "../blocks/embedBuilder.ts";
import type {
  ButtonStyle,
  ChannelFilter,
  CommandPermission,
  ActionRowSpec,
  EntitySelectKind,
} from "../types.ts";
import type { DocArticleSection } from "./docsData.ts";
import type { DocSlug } from "./docsMeta.ts";
import type { FaqItem } from "./landingData.ts";
import type { Locale } from "./publicRoutes.ts";
import type { ToolSlug } from "./toolsMeta.ts";

/*
 * The free Discord tools' copy. Each language's is a chunk of its own, which only that
 * language's tool pages load; the build reads both from `toolsCopyAll.ts`. Explanations use
 * the documentation's blocks and inline syntax, rendered by `DocBlockView`.
 */

/** What every tool page says around its tool. */
export interface ToolText {
  /** The tool's short name, for cards, breadcrumbs and the footer. */
  name: string;
  /** One sentence for the tools index and `llms.txt`. */
  summary: string;
  seoTitle: string;
  seoDescription: string;
  hero: { eyebrow: string; title: string; subtitle: string };
  /** How it works and what to know, after the tool. */
  sections: DocArticleSection[];
  faq: FaqItem[];
}

export interface EmbedToolUi {
  editorHeading: string;
  previewHeading: string;
  botName: string;
  reset: string;
  content: string;
  contentHint: string;
  embed: string;
  author: string;
  authorName: string;
  authorUrl: string;
  authorIconUrl: string;
  title: string;
  titleUrl: string;
  description: string;
  color: string;
  colorSwatch: (hex: string) => string;
  timestamp: string;
  images: string;
  thumbnailUrl: string;
  imageUrl: string;
  footer: string;
  footerText: string;
  footerIconUrl: string;
  fields: string;
  addField: string;
  fieldName: string;
  fieldValue: string;
  fieldInline: string;
  removeField: (index: number) => string;
  buttons: string;
  addButton: string;
  buttonLabel: string;
  buttonStyle: string;
  buttonId: string;
  removeButton: (index: number) => string;
  buttonStyles: Record<ButtonStyle, string>;
  characters: (used: number, limit: number) => string;
  totalCharacters: (used: number, limit: number) => string;
  overLimit: string;
  jsonHeading: string;
  jsonHint: string;
  copyJson: string;
  downloadJson: string;
  importHeading: string;
  importLabel: string;
  importButton: string;
  imported: string;
  importErrors: Record<DiscordJsonError, string>;
  openHeading: string;
  openText: string;
  openButton: string;
  /** The draft a visitor starts from. */
  sample: Pick<
    EmbedDraftSpec,
    "content" | "title" | "description" | "footerText" | "authorName" | "fields" | "buttons"
  >;
}

export interface PermissionsToolUi {
  bitfieldLabel: string;
  bitfieldHint: string;
  invalidBitfield: string;
  unknownBits: (bits: string) => string;
  selected: (count: number) => string;
  selectAll: string;
  clear: string;
  presetsLabel: string;
  presets: Record<PermissionPreset, string>;
  groups: Record<PermissionGroup, string>;
  administratorWarning: string;
  inviteHeading: string;
  clientIdLabel: string;
  clientIdHint: string;
  invalidClientId: string;
  guildIdLabel: string;
  guildIdHint: string;
  scopesLabel: string;
  scopes: { bot: string; commands: string };
  inviteLink: string;
  openInvite: string;
  copyLink: string;
}

export type PermissionPreset = "disblock" | "moderation" | "readOnly" | "administrator";

export interface TimestampToolUi {
  dateLabel: string;
  timeLabel: string;
  now: string;
  timeZone: (zone: string) => string;
  unixLabel: string;
  invalidUnix: string;
  tableCaption: string;
  styleColumn: string;
  codeColumn: string;
  previewColumn: string;
  styles: Record<DiscordTimestampStyle, string>;
  copyCode: (style: string) => string;
}

export interface FormattingToolUi {
  inputLabel: string;
  inputHint: string;
  previewHeading: string;
  botName: string;
  reset: string;
  sample: string;
  cheatSheetHeading: string;
  syntaxColumn: string;
  resultColumn: string;
  insert: (name: string) => string;
  cheatSheet: Array<{ name: string; syntax: string }>;
  length: (used: number, limit: number) => string;
}

export interface ComponentsToolUi {
  editorHeading: string;
  previewHeading: string;
  botName: string;
  reset: string;
  contentLabel: string;
  contentHint: string;
  rowsCount: (used: number, limit: number) => string;
  addButtonRow: string;
  addSelectRow: string;
  addEntitySelectRow: string;
  rowTitle: (index: number) => string;
  buttonsRowLabel: string;
  selectRowLabel: string;
  entitySelectRowLabel: string;
  removeRow: (index: number) => string;
  addButton: string;
  removeButton: (index: number) => string;
  buttonKindLabel: string;
  buttonKinds: { action: string; link: string };
  buttonLabel: string;
  buttonStyle: string;
  buttonStyles: Record<ButtonStyle, string>;
  buttonId: string;
  buttonUrl: string;
  buttonEmoji: string;
  disabledLabel: string;
  menuId: string;
  placeholderLabel: string;
  minValuesLabel: string;
  maxValuesLabel: string;
  optionsLabel: string;
  addOption: string;
  removeOption: (index: number) => string;
  optionLabel: string;
  optionValue: string;
  optionDescription: string;
  optionEmoji: string;
  optionDefault: string;
  entityKindLabel: string;
  entityKinds: Record<EntitySelectKind, string>;
  channelTypesLabel: string;
  channelTypes: Record<ChannelFilter, string>;
  validationHeading: string;
  validationOk: string;
  errors: Record<ComponentErrorCode, (value?: string | number) => string>;
  jsonHeading: string;
  jsonHint: string;
  copyJson: string;
  downloadJson: string;
  importHeading: string;
  importLabel: string;
  importButton: string;
  imported: string;
  importErrors: Record<ComponentsJsonReadReason, string>;
  openHeading: string;
  openText: string;
  openButton: string;
  adjustmentsNote: string;
  adjustments: Record<ComponentEditorAdjustment, string>;
  sampleContent: string;
  sampleRows: ActionRowSpec[];
}

export interface SnowflakeToolUi {
  decodeHeading: string;
  inputLabel: string;
  inputHint: string;
  loadExample: string;
  clear: string;
  emptyState: string;
  invalidInput: string;
  kinds: Record<SnowflakeSourceKind, string>;
  localDateLabel: string;
  utcDateLabel: string;
  ageLabel: string;
  timestampCodeLabel: string;
  workerLabel: string;
  processLabel: string;
  incrementLabel: string;
  timeZone: (zone: string) => string;
  reverseHeading: string;
  reverseHint: string;
  dateLabel: string;
  timeLabel: string;
  now: string;
  reverseResultLabel: string;
  beforeEpochError: string;
  sampleInput: string;
}

export interface ColorPickerToolUi {
  pickerHeading: string;
  colorInputLabel: string;
  hexLabel: string;
  intLabel: string;
  rgbLabel: string;
  hslLabel: string;
  invalidHex: string;
  invalidInt: string;
  invalidRgb: string;
  invalidHsl: string;
  roleZeroNote: string;
  brandHeading: string;
  roleHeading: string;
  swatchLabel: (name: string, hex: string, int: number) => string;
  swatchNames: Record<string, string>;
  previewHeading: string;
  darkThemeLabel: string;
  lightThemeLabel: string;
  roleNameLabel: string;
  roleSampleName: string;
  embedSampleAuthor: string;
  embedSampleTitle: string;
  embedSampleBody: string;
  contrastLabel: (ratio: string) => string;
  contrastPass: string;
  contrastLargeOnly: string;
  contrastFail: string;
  useInEmbedBuilder: string;
}

export interface SlashCommandToolUi {
  editorHeading: string;
  reset: string;
  nameLabel: string;
  nameHint: string;
  descriptionLabel: string;
  permissionsLabel: string;
  permissions: Record<CommandPermission, string>;
  contextsLabel: string;
  contexts: Record<"guild" | "botDm" | "privateChannel", string>;
  nsfwLabel: string;
  optionsHeading: string;
  optionsCount: (used: number, limit: number) => string;
  totalChars: (used: number, limit: number) => string;
  addOption: string;
  addSubcommand: string;
  addGroup: string;
  removeNode: (index: number) => string;
  optionNameLabel: string;
  optionTypeLabel: string;
  optionTypes: Record<SlashOptionNodeKind, string>;
  optionDescriptionLabel: string;
  requiredLabel: string;
  autocompleteLabel: string;
  minValueLabel: string;
  maxValueLabel: string;
  minLengthLabel: string;
  maxLengthLabel: string;
  channelTypesLabel: string;
  channelTypeNames: Record<number, string>;
  choicesLabel: string;
  addChoice: string;
  removeChoice: (index: number) => string;
  choiceNameLabel: string;
  choiceValueLabel: string;
  subcommandsLabel: string;
  validationHeading: string;
  validationOk: string;
  errors: Record<SlashCommandErrorCode, (value?: string | number) => string>;
  jsonHeading: string;
  jsonHint: string;
  copyJson: string;
  downloadJson: string;
  curlHeading: string;
  applicationIdLabel: string;
  copyCurl: string;
  importHeading: string;
  importLabel: string;
  importButton: string;
  imported: string;
  importErrors: Record<SlashCommandJsonReadReason, string>;
  openHeading: string;
  openText: string;
  openButton: string;
  droppedFieldsHeading: string;
  droppedFields: Record<DroppedCommandEditorField, string>;
  sample: SlashCommandDraft;
}

/** Each tool's own controls. */
export interface ToolUis {
  "discord-embed-builder": EmbedToolUi;
  "discord-permissions-calculator": PermissionsToolUi;
  "discord-timestamp-generator": TimestampToolUi;
  "discord-text-formatting": FormattingToolUi;
  "discord-components-builder": ComponentsToolUi;
  "discord-snowflake-decoder": SnowflakeToolUi;
  "discord-color-picker": ColorPickerToolUi;
  "discord-slash-command-builder": SlashCommandToolUi;
}

export interface ToolsCopy {
  index: {
    seo: { title: string; description: string };
    hero: { eyebrow: string; title: string; subtitle: string };
    open: (name: string) => string;
  };
  common: {
    breadcrumb: string;
    browserOnly: string;
    toolLabel: (name: string) => string;
    faqHeading: string;
    relatedHeading: string;
    relatedTools: string;
    relatedDocs: string;
    relatedTemplates: string;
    allTools: string;
    /** The documentation's article titles, as the articles name themselves (tested). */
    docTitles: Record<DocSlug, string>;
    copy: string;
    copied: string;
    cta: { title: string; subtitle: string; button: string; templates: string };
  };
  tools: Record<ToolSlug, ToolText>;
  ui: ToolUis;
}

const TOOLS_COPY_LOADERS: Record<Locale, () => Promise<ToolsCopy>> = {
  en: () => import("./toolsCopy.en.ts").then((mod) => mod.TOOLS_EN),
  fr: () => import("./toolsCopy.fr.ts").then((mod) => mod.TOOLS_FR),
};

const loadedToolsCopy = new Map<Locale, Promise<ToolsCopy>>();

/** The tools' copy in one language, loaded once and read with `use`. */
export function loadToolsCopy(locale: Locale): Promise<ToolsCopy> {
  let copy = loadedToolsCopy.get(locale);
  if (!copy) {
    copy = TOOLS_COPY_LOADERS[locale]();
    loadedToolsCopy.set(locale, copy);
  }
  return copy;
}

/** The source file of each language's copy, as the bundle names a chunk's module. */
export const TOOLS_COPY_SOURCES: Record<Locale, string> = {
  en: "src/data/toolsCopy.en.ts",
  fr: "src/data/toolsCopy.fr.ts",
};
