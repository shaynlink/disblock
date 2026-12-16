/** What the writing help does to a text: complete a variable, add Discord's formatting. */

/** A text with a selection, whose ends are equal for a plain caret. */
export interface TextSelection {
  text: string;
  start: number;
  end: number;
}

/** One replacement, and what to select after it. */
export interface TextEdit {
  from: number;
  to: number;
  insert: string;
  selectStart: number;
  selectEnd: number;
}

/** The variable being typed just before the caret: where its brace is, and what follows it. */
export function typedVariable({ text, start, end }: TextSelection): {
  from: number;
  query: string;
} | null {
  if (start !== end) {
    return null;
  }
  const match = /\{([^{}\s"',]*)$/.exec(text.slice(0, start));
  return match ? { from: match.index, query: match[1] } : null;
}

/** The part of a variable the user fills in, such as `PATH` in `{http.json.PATH}`. */
const TO_FILL = /[.:](NAME|ID|PATH)\}$/;

/** Writes a variable at the selection, in place of the one being typed if there is one. */
export function insertVariable(selection: TextSelection, token: string): TextEdit {
  const typed = typedVariable(selection);
  const from = typed ? typed.from : selection.start;
  const rest = typed ? (/^[^{}\s"',]*\}/.exec(selection.text.slice(selection.end))?.[0] ?? "") : "";
  const toFill = TO_FILL.exec(token);
  const selectEnd = from + token.length - (toFill ? 1 : 0);
  return {
    from,
    to: selection.end + rest.length,
    insert: token,
    selectStart: toFill ? selectEnd - toFill[1].length : selectEnd,
    selectEnd,
  };
}

/** Surrounds the selection with a mark such as `**`, or takes it off when it is there. */
export function toggleMark({ text, start, end }: TextSelection, mark: string): TextEdit {
  const size = mark.length;
  const selected = text.slice(start, end);
  const marked = text.slice(start - size, start) === mark && text.slice(end, end + size) === mark;
  // `**bold**` also starts and ends with `*`, which is not italic.
  const doubled = size === 1 && text[start - 2] === mark && text[start - 3] !== mark;
  if (start >= size && marked && !doubled) {
    return {
      from: start - size,
      to: end + size,
      insert: selected,
      selectStart: start - size,
      selectEnd: end - size,
    };
  }
  return {
    from: start,
    to: end,
    insert: `${mark}${selected}${mark}`,
    selectStart: start + size,
    selectEnd: end + size,
  };
}

/** Puts the selection in a code block, on lines of its own. */
export function codeBlock({ text, start, end }: TextSelection): TextEdit {
  const before = start > 0 && text[start - 1] !== "\n" ? "\n" : "";
  const after = end < text.length && text[end] !== "\n" ? "\n" : "";
  const open = `${before}\`\`\`\n`;
  const selected = text.slice(start, end);
  return {
    from: start,
    to: end,
    insert: `${open}${selected}\n\`\`\`${after}`,
    selectStart: start + open.length,
    selectEnd: start + open.length + selected.length,
  };
}

/** Starts every selected line with a prefix such as `> `, or takes it off when all have it. */
export function togglePrefix({ text, start, end }: TextSelection, prefix: string): TextEdit {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = text.indexOf("\n", end);
  const to = nextBreak === -1 ? text.length : nextBreak;
  const lines = text.slice(from, to).split("\n");
  const insert = (
    lines.every((line) => line.startsWith(prefix))
      ? lines.map((line) => line.slice(prefix.length))
      : lines.map((line) => prefix + line)
  ).join("\n");
  const selectEnd = from + insert.length;
  return { from, to, insert, selectStart: start === end ? selectEnd : from, selectEnd };
}

/** Makes the selection a Discord link, ready for its address to be typed. */
export function link({ text, start, end }: TextSelection, label: string): TextEdit {
  const words = text.slice(start, end) || label;
  const address = "https://";
  const selectStart = start + words.length + 3;
  return {
    from: start,
    to: end,
    insert: `[${words}](${address})`,
    selectStart,
    selectEnd: selectStart + address.length,
  };
}

export function applyEdit(text: string, { from, to, insert }: TextEdit): string {
  return text.slice(0, from) + insert + text.slice(to);
}

/** Lowercase without accents, so that "evenement" finds "événement". */
export function searchable(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** The variables that match what is typed: those whose name starts with it come first. */
export function matchVariables<T extends { token: string; description: string }>(
  variables: readonly T[],
  query: string,
): T[] {
  const wanted = searchable(query.trim().replace(/^\{|\}$/g, ""));
  if (wanted === "") {
    return [...variables];
  }
  const rank = ({ token, description }: T): number => {
    const name = searchable(token.slice(1, -1));
    if (name.startsWith(wanted)) {
      return 0;
    }
    if (name.split(/[.:_]/).some((part) => part.startsWith(wanted))) {
      return 1;
    }
    return name.includes(wanted) || searchable(description).includes(wanted) ? 2 : 3;
  };
  return variables
    .map((variable) => ({ variable, rank: rank(variable) }))
    .filter((match) => match.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map(({ variable }) => variable);
}
