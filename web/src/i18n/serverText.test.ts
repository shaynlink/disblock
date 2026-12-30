import { describe, expect, it } from "vite-plus/test";
import SERVER from "./source/server.json";
import { serverMessages, translateServerText } from "./serverText.ts";

/** Each message, with its values named for a test: `Value 1`, `Value 2`… */
function sample(message: string): { text: string; values: Record<string, string> } {
  const values: Record<string, string> = {};
  const text = message.replace(/\{(\w+)\}/g, (_match, name: string) => {
    values[name] ??= `Value ${Object.keys(values).length + 1}`;
    return values[name];
  });
  return { text, values };
}

describe("the server's messages", () => {
  // A translation that marks which message it is: what is recognised shows.
  const messages = serverMessages(
    Object.fromEntries(Object.keys(SERVER).map((message) => [message, `«${message}»`])),
  );

  it("are each recognised by their English, with what they held", () => {
    const wrong = Object.keys(SERVER).flatMap((message) => {
      const { text } = sample(message);
      const expected = `«${text}»`;
      const found = translateServerText(text, messages, "de");
      return found === expected ? [] : [`${message} → ${found}`];
    });
    expect(wrong).toEqual([]);
  });

  it("translate the texts they hold, but not names", () => {
    const words = serverMessages({
      "trigger #{0}: {reason}": "Auslöser Nr. {0}: {reason}",
      "`{action}` cannot be used with a `{trigger}` trigger":
        "`{action}` geht nicht mit einem `{trigger}`-Auslöser",
      "member join": "Mitglied tritt bei",
      reply: "antworten",
    });
    expect(
      translateServerText(
        "trigger #2: `reply` cannot be used with a `member join` trigger",
        words,
        "de",
      ),
    ).toBe("Auslöser Nr. 2: `reply` geht nicht mit einem `member join`-Auslöser");
    expect(translateServerText("trigger #2: reply", words, "de")).toBe("Auslöser Nr. 2: antworten");
    expect(translateServerText("something new", words, "de")).toBe("something new");
  });
});
