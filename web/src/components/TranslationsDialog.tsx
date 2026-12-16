import { type KeyboardEvent, useId, useRef, useState } from "react";
import { LocateFixed, Trash2 } from "lucide-react";
import * as Blockly from "blockly";
import {
  type TextGroup,
  type TranslatableCommand,
  type TranslatableText,
  addTargetLocale,
  clashingTexts,
  countMissing,
  countSetAside,
  languageName,
  listTranslatableCommands,
  removeTargetLocale,
  setMainLocale,
  targetLocales,
  translateText,
  translationProblem,
  translationProblemText,
  typedTranslation,
} from "../blocks/translations.ts";
import { botLanguages } from "../blocks/botLanguages.ts";
import { DISCORD_LOCALES } from "../discord/discordLimits.ts";
import { cn } from "../lib/styles.ts";
import { useI18n } from "../lib/useI18n.ts";
import { Tag } from "./Tag.tsx";
import { Button, Dialog, Input, Notice, Switch } from "./ui.tsx";

const ALL_COMMANDS = "";

const SELECT_CLASS =
  "h-[34px] max-w-full cursor-pointer rounded-md border border-line-control bg-surface-2 px-2.5 text-sm text-ink shadow-raise hover:border-ink-muted";

function textsOf(commands: readonly TranslatableCommand[]): TranslatableText[] {
  return commands.flatMap((command) => command.groups.flatMap((group) => group.texts));
}

/** What the panel shows of a workspace, read again after each change. */
function readPanel(workspace: Blockly.Workspace) {
  const commands = listTranslatableCommands(workspace);
  return {
    commands,
    main: botLanguages(workspace).main,
    locales: targetLocales(workspace, textsOf(commands)),
    setAside: countSetAside(workspace),
  };
}

/** What a member reads for a text: its translation, or the original without one. */
function shown(text: TranslatableText, locale: string): string {
  return text.localizations[locale] ?? text.original;
}

/** One text: its original, and its translation to type. */
function TextRow({
  text,
  locale,
  language,
  clashes,
  onTranslate,
}: {
  text: TranslatableText;
  locale: string;
  language: string;
  clashes: boolean;
  onTranslate: (text: TranslatableText, translation: string, undoGroup: string) => void;
}) {
  const copy = useI18n().copy.editor.translations;
  const problemId = useId();
  const undoGroup = useRef("");
  const translation = text.localizations[locale] ?? "";
  const problem = translation ? translationProblem(text.rule, translation) : null;
  const message = problem
    ? translationProblemText(problem, copy)
    : clashes
      ? copy.problems.clash
      : null;
  const detail = text.role.endsWith("description") || text.role === "choice";

  return (
    <li className="grid items-start gap-x-4 gap-y-1.5 px-3.5 py-2.5 text-sm sm:grid-cols-[7.5rem_minmax(0,1fr)_minmax(0,1.2fr)]">
      <span
        className={cn(
          "text-xs leading-5 sm:pt-[7px]",
          detail ? "text-ink-muted sm:pl-3" : "font-medium text-ink",
        )}
      >
        {copy.roles[text.role]}
      </span>
      <span className="leading-5 break-words text-ink sm:pt-[7px]">{text.original}</span>
      <div className="min-w-0">
        <Input
          data-translation=""
          lang={locale}
          value={translation}
          spellCheck={text.rule === "description"}
          autoComplete="off"
          aria-label={copy.inputLabel(copy.roles[text.role], text.original, language)}
          aria-invalid={problem !== null}
          aria-describedby={message ? problemId : undefined}
          onFocus={() => {
            undoGroup.current = Blockly.utils.idGenerator.genUid();
          }}
          onChange={(event) =>
            onTranslate(text, typedTranslation(text.rule, event.target.value), undoGroup.current)
          }
        />
        {message && (
          <p
            id={problemId}
            className={cn("mt-1 text-xs", problem ? "text-danger" : "text-warning")}
          >
            {message.charAt(0).toUpperCase() + message.slice(1)}
          </p>
        )}
      </div>
    </li>
  );
}

/** The command as Discord shows it to a member who uses this language. */
function Preview({
  command,
  group,
  locale,
  language,
}: {
  command: TranslatableCommand;
  group: TextGroup;
  locale: string;
  language: string;
}) {
  const copy = useI18n().copy.editor.translations;
  const read = (role: TranslatableText["role"]) => {
    const text = group.texts.find((entry) => entry.role === role);
    return text ? shown(text, locale) : null;
  };
  const block = group.texts[0]?.blocks[0];
  const parents = command.groups[0].texts.filter(
    (text) => group.title !== null && block !== undefined && text.blocks.includes(block),
  );
  const name = [
    ...parents.map((text) => shown(text, locale)),
    read("command") ?? read("subcommand") ?? read("menu"),
  ]
    .filter(Boolean)
    .join(" ");
  const options = group.texts.filter((text) => text.role === "option");
  const description = read("description");
  return (
    <div className="border-b border-line bg-surface-0 px-3.5 py-2.5">
      <p className="text-[11px] leading-4 text-ink-muted">{copy.preview(language)}</p>
      <p lang={locale} className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-ink">
        <span className="font-semibold">
          {command.kind === "slash" ? "/" : ""}
          {name}
        </span>
        {options.map((option) => (
          <span key={option.key} className="rounded-xs bg-surface-3 px-1.5 text-xs leading-5">
            {shown(option, locale)}
          </span>
        ))}
      </p>
      {description && (
        <p lang={locale} className="text-xs leading-5 break-words text-ink-muted">
          {description}
        </p>
      )}
    </div>
  );
}

/** One of Discord's languages to pick, by its name in the app's language. */
function LanguageSelect({
  value,
  placeholder,
  exclude,
  className,
  onPick,
  ...labels
}: {
  value: string;
  placeholder: string;
  exclude: readonly string[];
  className?: string;
  onPick: (locale: string) => void;
  id?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
}) {
  const { locale: appLocale } = useI18n();
  const languages = DISCORD_LOCALES.filter((entry) => !exclude.includes(entry))
    .map((locale) => ({ locale, name: languageName(locale, appLocale) }))
    .sort((a, b) => a.name.localeCompare(b.name, appLocale));
  return (
    <select
      {...labels}
      value={value}
      onChange={(event) => onPick(event.target.value)}
      className={cn(SELECT_CLASS, className)}
    >
      <option value="" disabled>
        {placeholder}
      </option>
      {languages.map(({ locale, name }) => (
        <option key={locale} value={locale}>
          {name}
        </option>
      ))}
    </select>
  );
}

/**
 * The translations of the bot's commands, one language at a time: every text next to its
 * original. What is typed is written in the blocks at once, where undo can take it back.
 */
export function TranslationsDialog({
  open,
  workspace,
  initialBlockId = null,
  onClose,
  onFocusBlock,
}: {
  open: boolean;
  workspace: Blockly.Workspace;
  /** Opens on the command of this block; on all of them without one. */
  initialBlockId?: string | null;
  onClose: () => void;
  onFocusBlock: (blockId: string) => void;
}) {
  const { copy: appCopy, locale: appLocale } = useI18n();
  const copy = appCopy.editor.translations;
  const [{ commands, main, locales, setAside }, setPanel] = useState(() => readPanel(workspace));
  const [commandKey, setCommandKey] = useState(
    () =>
      commands.find((command) => command.blockIds.includes(initialBlockId ?? ""))?.key ??
      ALL_COMMANDS,
  );
  const [picked, setPicked] = useState<string | null>(null);
  /** With "missing only": the texts that were missing then, so none leaves while it is typed. */
  const [pending, setPending] = useState<ReadonlySet<string> | null>(null);
  const [confirming, setConfirming] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  const mainId = useId();
  const mainHintId = useId();
  const targetsId = useId();
  const refresh = () => setPanel(readPanel(workspace));
  const locale = picked !== null && locales.includes(picked) ? picked : (locales[0] ?? null);
  const language = locale ? languageName(locale, appLocale) : "";
  const inScope = (key: string) =>
    key === ALL_COMMANDS ? commands : commands.filter((command) => command.key === key);
  const scope = inScope(commandKey);
  const scopeTexts = textsOf(scope);
  const clashes = locale ? clashingTexts(textsOf(commands), locale) : new Set<string>();

  const missingKeys = (key: string, inLocale: string | null) =>
    new Set(
      textsOf(inScope(key))
        .filter((text) => inLocale !== null && !text.localizations[inLocale])
        .map((text) => text.key),
    );
  const choose = (next: { locale?: string; commandKey?: string }) => {
    const nextLocale = next.locale ?? locale;
    const nextKey = next.commandKey ?? commandKey;
    setPicked(nextLocale);
    setCommandKey(nextKey);
    setPending((current) => (current ? missingKeys(nextKey, nextLocale) : null));
    setConfirming(false);
  };
  const translate = (text: TranslatableText, translation: string, undoGroup: string) => {
    if (!locale) {
      return;
    }
    translateText(text, locale, translation, undoGroup);
    refresh();
  };
  const chooseMain = (next: string) => {
    setMainLocale(workspace, next);
    refresh();
    setPending(null);
    setConfirming(false);
  };
  const addLanguage = (next: string) => {
    addTargetLocale(workspace, next);
    refresh();
    choose({ locale: next });
  };
  const removeLanguage = () => {
    if (!locale) {
      return;
    }
    removeTargetLocale(workspace, locale);
    refresh();
    setPicked(null);
    setPending(null);
    setConfirming(false);
  };
  const translatedCount = locale
    ? textsOf(commands).filter((text) => text.localizations[locale]).length
    : 0;
  const askRemoval = () => {
    if (translatedCount > 0) {
      setConfirming(true);
    } else {
      removeLanguage();
    }
  };
  /** Enter goes to the next translation, as in a spreadsheet. */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) {
      return;
    }
    const inputs = [
      ...(list.current?.querySelectorAll<HTMLInputElement>("[data-translation]") ?? []),
    ];
    const index = inputs.indexOf(event.target as HTMLInputElement);
    if (index >= 0) {
      event.preventDefault();
      inputs[index + 1]?.focus();
    }
  };

  const sections = scope
    .map((command) => ({
      command,
      groups: command.groups
        .map((group) => ({
          group,
          texts: pending ? group.texts.filter((text) => pending.has(text.key)) : group.texts,
        }))
        .filter(({ texts }) => texts.length > 0),
    }))
    .filter(({ groups }) => groups.length > 0);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={copy.title}
      description={copy.description}
      size="xl"
    >
      {commands.length === 0 ? (
        <p className="rounded-lg border border-line p-6 text-center text-sm text-ink-muted">
          {copy.noCommands}
        </p>
      ) : (
        <>
          <div className="grid gap-x-8 gap-y-4 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
            <div className="space-y-1.5">
              <label htmlFor={mainId} className="block text-xs font-medium text-ink">
                {copy.mainLabel}
              </label>
              <LanguageSelect
                id={mainId}
                aria-describedby={mainHintId}
                value={main ?? ""}
                placeholder={copy.chooseMain}
                exclude={[]}
                className="w-full"
                onPick={chooseMain}
              />
              <p id={mainHintId} className="text-xs leading-4 text-ink-muted">
                {copy.mainHint}
                {main && setAside > 0 && (
                  <> {copy.setAside(setAside, languageName(main, appLocale))}</>
                )}
              </p>
            </div>
            {main && (
              <div role="group" aria-labelledby={targetsId} className="space-y-1.5">
                <p id={targetsId} className="text-xs font-medium text-ink">
                  {copy.languagesLabel}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {locales.map((entry) => {
                    const missing = countMissing(scopeTexts, entry);
                    return (
                      <button
                        key={entry}
                        type="button"
                        aria-pressed={entry === locale}
                        onClick={() => choose({ locale: entry })}
                        className={cn(
                          "inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors",
                          entry === locale
                            ? "border-line-strong bg-surface-3 text-ink shadow-raise"
                            : "border-line text-ink-muted hover:text-ink",
                        )}
                      >
                        <span className="first-letter:uppercase">
                          {languageName(entry, appLocale)}
                        </span>
                        <Tag tone={missing > 0 ? "warning" : "accent"}>
                          {missing > 0 ? copy.missing(missing) : copy.complete}
                        </Tag>
                      </button>
                    );
                  })}
                  <LanguageSelect
                    value=""
                    aria-label={copy.addLanguage}
                    placeholder={copy.addLanguage}
                    exclude={[main, ...locales]}
                    onPick={addLanguage}
                  />
                </div>
              </div>
            )}
          </div>

          {main === null || locale === null ? (
            <p className="rounded-lg border border-line p-6 text-center text-sm text-ink-muted">
              {main === null ? copy.noMain : copy.noLanguage}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <select
                  aria-label={copy.commandLabel}
                  value={commandKey}
                  onChange={(event) => choose({ commandKey: event.target.value })}
                  className={SELECT_CLASS}
                >
                  <option value={ALL_COMMANDS}>{copy.allCommands}</option>
                  {commands.map((command) => (
                    <option key={command.key} value={command.key}>
                      {command.kind === "slash"
                        ? `/${command.name}`
                        : `${copy.menus[command.kind]} · ${command.name}`}
                    </option>
                  ))}
                </select>
                <Switch
                  label={copy.onlyMissing}
                  checked={pending !== null}
                  onChange={(checked) =>
                    setPending(checked ? missingKeys(commandKey, locale) : null)
                  }
                >
                  {copy.onlyMissing}
                </Switch>
                <Button variant="ghost" size="sm" className="ml-auto" onClick={askRemoval}>
                  <Trash2 aria-hidden="true" />
                  {copy.removeLanguage(language)}
                </Button>
              </div>

              {confirming && (
                <Notice
                  tone="warning"
                  action={
                    <>
                      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                        {copy.keep}
                      </Button>
                      <Button variant="outline" size="sm" onClick={removeLanguage}>
                        {copy.remove}
                      </Button>
                    </>
                  }
                >
                  {copy.confirmRemoval(language, translatedCount)}
                </Notice>
              )}

              <div
                aria-hidden="true"
                className="-mb-2 hidden gap-x-4 px-3.5 text-xs text-ink-muted sm:grid sm:grid-cols-[7.5rem_minmax(0,1fr)_minmax(0,1.2fr)]"
              >
                <span />
                <span className="first-letter:uppercase">{languageName(main, appLocale)}</span>
                <span className="first-letter:uppercase">{language}</span>
              </div>
              <div
                ref={list}
                onKeyDown={onKeyDown}
                className="max-h-[55dvh] space-y-4 overflow-y-auto pr-1 md:max-h-[max(14rem,calc(90dvh-20rem))]"
              >
                {sections.length === 0 && (
                  <p className="rounded-lg border border-line p-6 text-center text-sm text-ink-muted">
                    {copy.allTranslated(language)}
                  </p>
                )}
                {sections.map(({ command, groups }) => (
                  <section
                    key={command.key}
                    className="overflow-hidden rounded-lg border border-line bg-surface-1"
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-2">
                      <h2 className="min-w-0 text-sm font-semibold break-words text-ink">
                        {command.kind === "slash" ? `/${command.name}` : command.name}
                        {command.kind !== "slash" && (
                          <span className="ml-2 text-xs font-normal text-ink-muted">
                            {copy.menus[command.kind]}
                          </span>
                        )}
                      </h2>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          onFocusBlock(command.blockIds[0]);
                          onClose();
                        }}
                      >
                        <LocateFixed aria-hidden="true" />
                        {appCopy.editor.issues.focus}
                      </Button>
                    </div>
                    {groups.map(({ group, texts }) => (
                      <div key={group.key} className="not-first:border-t not-first:border-line">
                        {group.title && (
                          <h3 className="border-b border-line px-3.5 py-2 text-xs font-semibold text-ink-muted">
                            {group.title}
                          </h3>
                        )}
                        {(group.title !== null || command.groups.length === 1) && (
                          <Preview
                            command={command}
                            group={group}
                            locale={locale}
                            language={language}
                          />
                        )}
                        <ul className="divide-y divide-line">
                          {texts.map((text) => (
                            <TextRow
                              key={`${locale}:${text.key}`}
                              text={text}
                              locale={locale}
                              language={language}
                              clashes={clashes.has(text.key)}
                              onTranslate={translate}
                            />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </Dialog>
  );
}
