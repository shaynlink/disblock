import {
  Bold,
  Braces,
  Code,
  EyeOff,
  Italic,
  Link,
  List,
  type LucideIcon,
  Quote,
  SquareCode,
  Strikethrough,
  Underline,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { TextSession } from "../../blocks/fieldSessions.ts";
import {
  type TextEdit,
  type TextSelection,
  codeBlock,
  link,
  toggleMark,
  togglePrefix,
} from "../../blocks/textEditing.ts";
import { showsMarkdown } from "../../blocks/textFields.ts";
import { type TextToken, TextVariables } from "../../blocks/textVariables.ts";
import type { AppCopy } from "../../lib/i18nCopy.ts";
import { cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { Button } from "../ui.tsx";
import { TokenProblems, VariableList } from "./VariableList.tsx";
import { keepFocus, useSuggestions } from "./useSuggestions.ts";

type FormatName = Exclude<keyof AppCopy["editor"]["variables"]["format"], "label">;

const FORMATS: ReadonlyArray<{
  name: FormatName;
  icon: LucideIcon;
  /** With ⌘ or Ctrl. */
  key?: string;
  edit: (selection: TextSelection, linkLabel: string) => TextEdit;
}> = [
  { name: "bold", icon: Bold, key: "b", edit: (text) => toggleMark(text, "**") },
  { name: "italic", icon: Italic, key: "i", edit: (text) => toggleMark(text, "*") },
  { name: "underline", icon: Underline, key: "u", edit: (text) => toggleMark(text, "__") },
  { name: "strike", icon: Strikethrough, edit: (text) => toggleMark(text, "~~") },
  { name: "spoiler", icon: EyeOff, edit: (text) => toggleMark(text, "||") },
  { name: "code", icon: Code, edit: (text) => toggleMark(text, "`") },
  { name: "codeBlock", icon: SquareCode, edit: (text) => codeBlock(text) },
  { name: "quote", icon: Quote, edit: (text) => togglePrefix(text, "> ") },
  { name: "list", icon: List, edit: (text) => togglePrefix(text, "- ") },
  { name: "link", icon: Link, edit: (text, label) => link(text, label) },
];

/** Same box for the text and the colours drawn behind it, so that both wrap alike. */
const TEXT_BOX =
  "w-full px-2.5 py-2 font-sans text-[13px] leading-5 break-words whitespace-pre-wrap [scrollbar-gutter:stable]";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);
const shortcut = (key: string) => (isMac ? `⌘${key}` : `Ctrl+${key}`);

/** The text with its variables coloured: those that work, and those that will not. */
function ColouredText({ text, tokens }: { text: string; tokens: readonly TextToken[] }) {
  return (
    <>
      {tokens.map(({ token, start, problem }, index) => (
        <span key={start}>
          {text.slice(tokens[index - 1]?.end ?? 0, start)}
          <mark
            className={cn(
              "rounded-xs bg-info-soft text-transparent",
              problem && "bg-warning-soft shadow-[inset_0_-2px_0_var(--warning)]",
            )}
          >
            {token}
          </mark>
        </span>
      ))}
      {/* A last line break only takes a line when something follows it. */}
      {text.slice(tokens.at(-1)?.end ?? 0)}{" "}
    </>
  );
}

/** Writes a long text: formatting, variables that exist at this point, and what is wrong. */
export function TextEditor({ session }: { session: TextSession }) {
  const { copy, locale } = useI18n();
  const text = copy.editor.variables;
  const listId = useId();
  const { block, field, maxLength } = session;
  const fieldName = field.name ?? "";
  const reader = useMemo(() => new TextVariables(block.workspace, locale), [block, locale]);
  const variables = useMemo(() => reader.offered(block, fieldName), [reader, block, fieldName]);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const colours = useRef<HTMLDivElement>(null);
  const [initial] = useState(() => String(field.getValue() ?? ""));
  const [value, setValue] = useState(initial);
  const suggestions = useSuggestions(textarea, variables, false);
  const tokens = suggestions.settled(reader.read(block, fieldName, value));

  useEffect(() => {
    const element = textarea.current;
    const frame = requestAnimationFrame(() => {
      element?.focus({ preventScroll: true });
      element?.setSelectionRange(element.value.length, element.value.length);
    });
    return () => cancelAnimationFrame(frame);
  }, [session]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    // The canvas has shortcuts of its own.
    event.stopPropagation();
    const format =
      event.metaKey || event.ctrlKey
        ? FORMATS.find(({ key }) => key === event.key.toLowerCase())
        : undefined;
    if (event.key === "Escape") {
      event.preventDefault();
      session.cancel();
    } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      session.close();
    } else if (format && showsMarkdown(block.type, fieldName)) {
      event.preventDefault();
      suggestions.edit((selection) => format.edit(selection, text.textLabel));
    }
  };

  const length = value.length;
  return (
    <div className="w-[460px] max-w-[86vw] p-1.5 font-sans text-ink" onKeyDown={onKeyDown}>
      {showsMarkdown(block.type, fieldName) && (
        <div
          role="toolbar"
          aria-label={text.format.label}
          className="mb-1.5 flex flex-wrap gap-0.5"
        >
          {FORMATS.map(({ name, icon: Icon, key, edit }) => (
            <button
              key={name}
              type="button"
              aria-label={text.format[name]}
              title={
                key ? `${text.format[name]} (${shortcut(key.toUpperCase())})` : text.format[name]
              }
              onMouseDown={keepFocus}
              onClick={() => suggestions.edit((selection) => edit(selection, text.textLabel))}
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-surface-3 hover:text-ink"
            >
              <Icon className="size-4" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      <div className="relative rounded-md border border-line-control bg-surface-1 focus-within:border-focus">
        <div
          ref={colours}
          aria-hidden="true"
          className={cn(
            TEXT_BOX,
            "pointer-events-none absolute inset-0 overflow-hidden text-transparent",
          )}
        >
          <ColouredText text={value} tokens={tokens} />
        </div>
        <textarea
          ref={textarea}
          defaultValue={initial}
          aria-label={text.textLabel}
          aria-controls={listId}
          aria-activedescendant={
            suggestions.active >= 0 ? `${listId}-${suggestions.active}` : undefined
          }
          spellCheck
          onChange={(event) => {
            setValue(event.target.value);
            session.change(event.target.value);
          }}
          onScroll={(event) => {
            if (colours.current) {
              colours.current.scrollTop = event.currentTarget.scrollTop;
            }
          }}
          className={cn(
            TEXT_BOX,
            "relative block h-28 max-h-[40vh] min-h-20 resize-y bg-transparent text-ink outline-none",
          )}
        />
      </div>

      <div className="mt-1.5">
        <TokenProblems tokens={tokens} />
      </div>

      {variables.length > 0 && (
        <section className="mt-1.5 rounded-md border border-line">
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() =>
              suggestions.edit(({ start, end }) => ({
                from: start,
                to: end,
                insert: "{",
                selectStart: start + 1,
                selectEnd: start + 1,
              }))
            }
            className="flex w-full cursor-pointer items-center gap-2 rounded-t-md border-b border-line px-2.5 py-1.5 text-left text-xs font-medium hover:bg-surface-3"
          >
            <Braces className="size-3.5 text-ink-muted" aria-hidden="true" />
            <span className="whitespace-nowrap">{text.insert}</span>
            <span className="truncate font-normal text-ink-faint">
              {suggestions.active >= 0 ? text.keys : text.insertHint}
            </span>
          </button>
          <VariableList
            id={listId}
            variables={suggestions.matches}
            query={suggestions.query}
            active={suggestions.active}
            onActive={suggestions.setActive}
            onPick={suggestions.insert}
            className="h-36"
          />
        </section>
      )}

      <div className="mt-2 flex items-center justify-between gap-2">
        <span
          className={cn(
            "text-xs text-ink-muted tabular-nums",
            length >= maxLength * 0.85 && "text-warning",
            length > maxLength && "font-semibold text-danger",
          )}
        >
          {length.toLocaleString(locale)} / {maxLength.toLocaleString(locale)}
        </span>
        <Button size="sm" onClick={session.close} title={shortcut("↵")}>
          {text.done}
        </Button>
      </div>
    </div>
  );
}
