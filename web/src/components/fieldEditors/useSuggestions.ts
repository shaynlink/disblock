import { type RefObject, useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import {
  type TextEdit,
  insertVariable,
  matchVariables,
  typedVariable,
} from "../../blocks/textEditing.ts";
import type { TextToken, TextVariable } from "../../blocks/textVariables.ts";

type TextElement = HTMLInputElement | HTMLTextAreaElement;

/** Keeps the caret in the text while the mouse uses what is around it. */
export const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();

const selectionOf = (element: TextElement) => ({
  text: element.value,
  start: element.selectionStart ?? element.value.length,
  end: element.selectionEnd ?? element.value.length,
});

/** Edits a text as if typed, so that the browser's undo takes it back. */
export function editText(element: TextElement, edit: TextEdit): void {
  element.focus({ preventScroll: true });
  element.setSelectionRange(edit.from, edit.to);
  const typed =
    edit.insert === ""
      ? document.execCommand("delete")
      : document.execCommand("insertText", false, edit.insert);
  if (!typed) {
    element.setRangeText(edit.insert, edit.from, edit.to, "end");
    element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  }
  element.setSelectionRange(edit.selectStart, edit.selectEnd);
}

/**
 * The variables suggested for a text: all of them, or those matching the one being typed after
 * a brace, which the arrow keys and Enter then choose from.
 */
export function useSuggestions(
  element: RefObject<TextElement | null>,
  variables: readonly TextVariable[],
  /** The keys choose from the list even when no variable is being typed. */
  browsing: boolean,
  onDismiss?: () => void,
) {
  const [typed, setTyped] = useState<{ from: number; query: string } | null>(null);
  const query = typed?.query ?? null;
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(0);
  const choosing = browsing || (query !== null && !dismissed);
  const matches = useMemo(
    () => matchVariables(variables, dismissed ? "" : (query ?? "")),
    [variables, query, dismissed],
  );

  const refresh = useCallback(() => {
    setTyped(element.current ? typedVariable(selectionOf(element.current)) : null);
  }, [element]);

  const insert = useCallback(
    (token: string) => {
      if (element.current) {
        editText(element.current, insertVariable(selectionOf(element.current), token));
        refresh();
      }
    },
    [element, refresh],
  );

  const onInput = useEffectEvent(() => {
    setDismissed(false);
    setActive(0);
    refresh();
  });

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!choosing || event.isComposing || event.metaKey || event.ctrlKey) {
      return;
    }
    if (event.key === "Escape") {
      setDismissed(true);
      onDismiss?.();
    } else if (matches.length === 0) {
      return;
    } else if (event.key === "ArrowDown") {
      setActive((index) => (index + 1) % matches.length);
    } else if (event.key === "ArrowUp") {
      setActive((index) => (index - 1 + matches.length) % matches.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      insert(matches[Math.min(active, matches.length - 1)].token);
    } else {
      return;
    }
    // Blockly and the form would otherwise close the field.
    event.preventDefault();
    event.stopImmediatePropagation();
  });

  // The listeners stay the same from render to render: Blockly's own can draw the page again
  // while a key is handled, and a listener put back during an event misses it.
  useEffect(() => {
    const target: HTMLElement | null = element.current;
    if (!target) {
      return;
    }
    const listeners = new AbortController();
    const { signal } = listeners;
    target.addEventListener("input", () => onInput(), { signal });
    target.addEventListener("keyup", refresh, { signal });
    target.addEventListener("click", refresh, { signal });
    target.addEventListener("keydown", (event) => onKeyDown(event), { capture: true, signal });
    return () => listeners.abort();
  }, [element, refresh]);

  return {
    matches,
    query: dismissed ? null : query,
    /** The row the keys point at, or -1 when they move the caret instead. */
    active: choosing ? Math.min(active, matches.length - 1) : -1,
    setActive,
    insert,
    /** The variables without the problem of the one being typed, which is not wrong yet. */
    settled: (tokens: readonly TextToken[]): TextToken[] =>
      tokens.map((token) => (token.start === typed?.from ? { ...token, problem: null } : token)),
    edit: (make: (selection: ReturnType<typeof selectionOf>) => TextEdit) => {
      if (element.current) {
        editText(element.current, make(selectionOf(element.current)));
        refresh();
      }
    },
  };
}
