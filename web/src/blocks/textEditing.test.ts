import { describe, expect, it } from "vite-plus/test";
import {
  type TextEdit,
  type TextSelection,
  applyEdit,
  codeBlock,
  insertVariable,
  link,
  matchVariables,
  toggleMark,
  togglePrefix,
  typedVariable,
} from "./textEditing.ts";

/** A selection written with `|` at each end, or one `|` for a caret. */
function selection(marked: string): TextSelection {
  const start = marked.indexOf("|");
  const last = marked.lastIndexOf("|");
  const text = marked.replaceAll("|", "");
  return { text, start, end: last === start ? start : last - 1 };
}

/** The text after an edit, its selection written the same way. */
function after({ text }: TextSelection, edit: TextEdit): string {
  const next = applyEdit(text, edit);
  const { selectStart: start, selectEnd: end } = edit;
  return start === end
    ? `${next.slice(0, start)}|${next.slice(start)}`
    : `${next.slice(0, start)}|${next.slice(start, end)}|${next.slice(end)}`;
}

const edited = (marked: string, edit: (from: TextSelection) => TextEdit) =>
  after(selection(marked), edit(selection(marked)));

describe("variables", () => {
  it("knows when one is being typed", () => {
    expect(typedVariable(selection("Hi {us|"))).toEqual({ from: 3, query: "us" });
    expect(typedVariable(selection("Hi {|"))).toEqual({ from: 3, query: "" });
    expect(typedVariable(selection("Hi {user}|"))).toBeNull();
    expect(typedVariable(selection("Hi {us er|"))).toBeNull();
    expect(typedVariable(selection("Hi |{user|"))).toBeNull();
  });

  it("replaces what was typed of it, or the selection", () => {
    const insert = (from: TextSelection) => insertVariable(from, "{user.name}");
    expect(edited("Hi {us|!", insert)).toBe("Hi {user.name}|!");
    expect(edited("Hi {us|er}!", insert)).toBe("Hi {user.name}|!");
    expect(edited("Hi |you|!", insert)).toBe("Hi {user.name}|!");
    expect(edited("Hi |", insert)).toBe("Hi {user.name}|");
  });

  it("selects the part to fill in", () => {
    expect(edited("{http|", (from) => insertVariable(from, "{http.json.PATH}"))).toBe(
      "{http.json.|PATH|}",
    );
  });

  it("ranks names before descriptions, whatever the accents", () => {
    const variables = [
      { token: "{audit.action}", description: "Utilisateur concerné" },
      { token: "{message.author}", description: "Auteur" },
      { token: "{event.name}", description: "Nom de l'événement" },
      { token: "{user.name}", description: "Nom" },
    ];
    const tokens = (query: string) => matchVariables(variables, query).map(({ token }) => token);
    expect(tokens("na")).toEqual(["{event.name}", "{user.name}"]);
    expect(tokens("us")).toEqual(["{user.name}"]);
    expect(tokens("evenement")).toEqual(["{event.name}"]);
    expect(tokens("uti")).toEqual(["{audit.action}"]);
    expect(tokens("")).toHaveLength(4);
  });
});

describe("formatting", () => {
  it("adds and takes off marks", () => {
    const bold = (from: TextSelection) => toggleMark(from, "**");
    const italic = (from: TextSelection) => toggleMark(from, "*");
    expect(edited("a |word| b", bold)).toBe("a **|word|** b");
    expect(edited("a **|word|** b", bold)).toBe("a |word| b");
    expect(edited("**|word|**", italic)).toBe("***|word|***");
    expect(edited("*|word|*", italic)).toBe("|word|");
    expect(edited("a |", bold)).toBe("a **|**");
  });

  it("quotes whole lines, and unquotes them", () => {
    const quote = (from: TextSelection) => togglePrefix(from, "> ");
    expect(edited("one\nt|wo\nth|ree", quote)).toBe("one\n|> two\n> three|");
    expect(edited("|> two\n> three|", quote)).toBe("|two\nthree|");
    expect(edited("on|e", quote)).toBe("> one|");
  });

  it("writes code blocks on their own lines, and links", () => {
    expect(edited("run |x|", codeBlock)).toBe("run \n```\n|x|\n```");
    expect(edited("see |docs|", (from) => link(from, "text"))).toBe("see [docs](|https://|)");
    expect(edited("|", (from) => link(from, "text"))).toBe("[text](|https://|)");
  });
});
