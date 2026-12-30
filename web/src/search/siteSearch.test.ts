import { describe, expect, it } from "vite-plus/test";
import { type IndexedPage, markdownSections, siteSearch } from "./siteSearch.ts";

const page = (path: string, title: string, sections: Array<[string | null, string]>) =>
  ({
    path,
    title,
    sections: sections.map(([heading, text]) => ({ heading, text })),
  }) satisfies IndexedPage;

const SITE = siteSearch([
  page("/docs/triggers/", "Triggers", [
    [null, "Every stack of blocks starts with a trigger."],
    ["Slash commands", "A bot registers a command. Members run the command from any channel."],
    ["Buttons", "A bot answers a click on a button."],
    ["Menus", "A bot answers a choice in a menu, like a button."],
  ]),
  page("/fr/docs/blocks/", "Blocs de modération", [[null, "Expulse un membre du serveur."]]),
  page("/pricing/", "Pricing", [["Pro", "A bot on Pro answers events. Profiles stay private."]]),
]);

const found = (query: string) => SITE.search(query).map(({ path, heading }) => [path, heading]);

describe("the site's search", () => {
  it("ranks the section about the subject first, whatever the question's words", () => {
    expect(found("How do I make a slash command?")[0]).toEqual([
      "/docs/triggers/",
      "Slash commands",
    ]);
  });

  it("ignores case, accents and word endings", () => {
    expect(found("MODERATION expulser")[0]).toEqual(["/fr/docs/blocks/", null]);
  });

  it("matches the beginnings of words only", () => {
    expect(found("rice")).toEqual([]);
    expect(found("pric")).toEqual([["/pricing/", "Pro"]]);
  });

  it("takes two sections of a page at most", () => {
    expect(found("bot").filter(([path]) => path === "/docs/triggers/")).toHaveLength(2);
  });

  it("finds words in languages written without spaces, and with combining marks", () => {
    const site = siteSearch([
      page("/zh-cn/docs/", "机器人", [[null, "如何创建您的第一个机器人。"]]),
      page("/th/docs/", "บอท", [[null, "สร้างบอทตัวแรกของคุณ"]]),
      page("/hi/docs/", "बॉट", [[null, "अपना पहला बॉट बनाएँ।"]]),
    ]);
    const paths = (query: string) => site.search(query).map(({ path }) => path);
    expect(paths("创建机器人")[0]).toBe("/zh-cn/docs/");
    expect(paths("สร้างบอท")[0]).toBe("/th/docs/");
    expect(paths("बॉट")).toEqual(["/hi/docs/"]);
  });

  it("finds nothing without a word", () => {
    expect(found("?!")).toEqual([]);
  });
});

describe("cutting a page into sections", () => {
  it("keeps the opening, and headings inside code as text", () => {
    const markdown =
      "# Title\n\nOpening.\n\n## One\n\n```bash\n## a comment\n```\n\n### Two\n\nText.\n\n## Empty";
    expect(markdownSections(markdown)).toEqual([
      { heading: null, text: "Opening." },
      { heading: "One", text: "```bash\n## a comment\n```" },
      { heading: "Two", text: "Text." },
    ]);
  });
});
