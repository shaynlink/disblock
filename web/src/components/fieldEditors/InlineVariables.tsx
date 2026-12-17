import { Braces, ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { EmojiSession, ImageSession, InlineSession } from "../../blocks/fieldSessions.ts";
import { TextVariables } from "../../blocks/textVariables.ts";
import { cn } from "../../lib/styles.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { TokenProblems, VariableList } from "./VariableList.tsx";
import { keepFocus, useSuggestions } from "./useSuggestions.ts";

/** Below a short text typed on its block: one line, that opens into the variables to insert. */
export function InlineVariables({
  session,
}: {
  session: InlineSession | EmojiSession | ImageSession;
}) {
  const { copy, locale } = useI18n();
  const text = copy.editor.variables;
  const listId = useId();
  const { block, field } = session;
  const fieldName = field.name ?? "";
  const reader = useMemo(() => new TextVariables(block.workspace, locale), [block, locale]);
  const variables = useMemo(() => reader.offered(block, fieldName), [reader, block, fieldName]);
  const [value, setValue] = useState(session.input.value);
  const [browsing, setBrowsing] = useState(false);
  const input = useRef<HTMLInputElement>(session.input);
  const suggestions = useSuggestions(input, variables, browsing, () => setBrowsing(false));
  const open = browsing || suggestions.query !== null;

  useEffect(() => {
    const { input: target } = session;
    const onInput = () => setValue(target.value);
    target.addEventListener("input", onInput);
    return () => target.removeEventListener("input", onInput);
  }, [session]);

  useEffect(() => {
    const { input: target } = session;
    target.setAttribute("aria-controls", listId);
    if (suggestions.active >= 0) {
      target.setAttribute("aria-activedescendant", `${listId}-${suggestions.active}`);
    } else {
      target.removeAttribute("aria-activedescendant");
    }
  }, [session, listId, suggestions.active]);

  const problems = (
    <TokenProblems tokens={suggestions.settled(reader.read(block, fieldName, value))} />
  );
  // The fields sent as typed have none to insert.
  if (variables.length === 0) {
    return problems;
  }
  return (
    <div className="w-[340px] max-w-[82vw] font-sans text-ink" onMouseDown={keepFocus}>
      <button
        type="button"
        tabIndex={-1}
        aria-expanded={open}
        onClick={() => setBrowsing(!open)}
        className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1 text-left text-xs font-medium hover:bg-surface-3"
      >
        <Braces className="size-3.5 text-ink-muted" aria-hidden="true" />
        {text.insert}
        <span className="font-normal text-ink-faint">{text.insertHint}</span>
        <ChevronDown
          className={cn("ml-auto size-3.5 text-ink-muted", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && (
        <VariableList
          id={listId}
          variables={suggestions.matches}
          query={suggestions.query}
          active={suggestions.active}
          onActive={suggestions.setActive}
          onPick={(token) => {
            suggestions.insert(token);
            setBrowsing(false);
          }}
          className="mt-1 max-h-52 border-t border-line"
        />
      )}
      {problems}
    </div>
  );
}
