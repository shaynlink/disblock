import { useEffect, useState } from "react";
import { EMOJI_CHOICES } from "../../blocks/emojis.ts";
import type { EmojiSession } from "../../blocks/fieldSessions.ts";
import { searchable } from "../../blocks/textEditing.ts";
import { useI18n } from "../../lib/useI18n.ts";
import { InlineVariables } from "./InlineVariables.tsx";
import { keepFocus } from "./useSuggestions.ts";

/** Below an emoji field: the common ones, found by name, and the variables that can hold one. */
export function EmojiPicker({ session }: { session: EmojiSession }) {
  const { copy } = useI18n();
  const text = copy.editor.fields.emoji;
  const { input } = session;
  // What the field already held is not a search: everything is listed until something is typed.
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onInput = () => setQuery(input.value);
    input.setAttribute("aria-label", text.label);
    input.addEventListener("input", onInput);
    return () => input.removeEventListener("input", onInput);
  }, [input, text]);

  // Only words search: an emoji, a custom one or a variable is already an answer.
  const word = /^:?([\p{L}\p{N}_+-]+)$/u.exec(query.trim())?.[1];
  const wanted = word === undefined ? "" : searchable(word);
  const found = EMOJI_CHOICES.filter(({ names, french }) =>
    [...names, french].some((words) => searchable(words).includes(wanted)),
  );

  return (
    <div className="w-[340px] max-w-[82vw] font-sans text-ink" onMouseDown={keepFocus}>
      {found.length > 0 ? (
        <div
          role="group"
          aria-label={text.label}
          className="grid max-h-44 grid-cols-9 overflow-y-auto overscroll-contain p-1"
        >
          {found.map(({ emoji, names }) => (
            <button
              key={emoji}
              type="button"
              tabIndex={-1}
              title={`:${names[0]}:`}
              aria-label={names[0].replaceAll("_", " ")}
              onClick={() => session.pick(emoji)}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-sm text-lg hover:bg-surface-3"
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : (
        <p className="px-2 py-2 text-xs text-ink-muted">{text.noMatch(query.trim())}</p>
      )}
      <p className="px-2 py-1.5 text-xs text-ink-faint">{text.custom}</p>
      <InlineVariables session={session} />
    </div>
  );
}
