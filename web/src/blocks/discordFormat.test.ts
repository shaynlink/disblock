import { describe, expect, it } from "vite-plus/test";
import {
  formatDiscordTimestamp,
  parseDiscordBlocks,
  tokenizeDiscordInline,
} from "./discordFormat.ts";

describe("Discord markdown and timestamp formatting", () => {
  it("formats <t:UNIX:style> tags for relative and absolute styles", () => {
    const baseMs = 1_700_000_000 * 1000;
    const relFuture = formatDiscordTimestamp(1_700_000_300, "R", baseMs);
    expect(relFuture.text).toBe("in 5 minutes");
    expect(relFuture.full).toContain("2023");

    const relPast = formatDiscordTimestamp(1_699_992_800, "R", baseMs);
    expect(relPast.text).toBe("2 hours ago");

    const shortDate = formatDiscordTimestamp(1_700_000_000, "d", baseMs);
    expect(shortDate.text).toMatch(/\d{2}\/\d{2}\/2023/);
  });

  it("parses codeblocks, headings, blockquotes, and paragraphs", () => {
    const blocks = parseDiscordBlocks(
      "# Title\n> Quoted line 1\n> Quoted line 2\n```ts\nconst x = 1;\n```\nDone",
    );
    expect(blocks).toEqual([
      { type: "heading", level: 1, text: "Title" },
      { type: "blockquote", lines: ["Quoted line 1", "Quoted line 2"] },
      { type: "codeblock", lang: "ts", code: "const x = 1;" },
      { type: "paragraph", text: "Done" },
    ]);
  });

  it("tokenizes bold, code, spoiler, timestamp, and snowflake mentions without breaking plain text", () => {
    const tokens = tokenizeDiscordInline(
      "Hi **Ada** `#general` ||secret|| <t:1700000120:R> <@123456789012345678>",
    );
    expect(tokens).toEqual([
      { type: "text", text: "Hi " },
      { type: "bold", children: [{ type: "text", text: "Ada" }] },
      { type: "text", text: " " },
      { type: "code", text: "#general" },
      { type: "text", text: " " },
      { type: "spoiler", children: [{ type: "text", text: "secret" }] },
      { type: "text", text: " " },
      { type: "timestamp", unix: 1_700_000_120, style: "R" },
      { type: "text", text: " " },
      { type: "mention", kind: "user", id: "123456789012345678" },
    ]);
  });

  it("formats timestamps in the reader's language", () => {
    const baseMs = 1_700_000_000 * 1000;
    expect(formatDiscordTimestamp(1_700_000_300, "R", baseMs, "fr-FR").text).toBe("dans 5 minutes");
    expect(formatDiscordTimestamp(1_700_000_000, "D", baseMs, "fr-FR").text).toContain(
      "novembre 2023",
    );
  });

  it("parses subtext, lists and quotes that run to the end of the message", () => {
    expect(parseDiscordBlocks("-# small print\n- one\n- two\n1. first\n2. second")).toEqual([
      { type: "subtext", text: "small print" },
      { type: "list", ordered: false, items: ["one", "two"] },
      { type: "list", ordered: true, items: ["first", "second"] },
    ]);
    expect(parseDiscordBlocks("Intro\n>>> quoted\nstill quoted")).toEqual([
      { type: "paragraph", text: "Intro" },
      { type: "blockquote", lines: ["quoted", "still quoted"] },
    ]);
  });

  it("tokenizes custom emojis, command mentions, @everyone and bold italics", () => {
    expect(
      tokenizeDiscordInline("<a:wave:123456789012345678> </rank:123456789012345679> @here"),
    ).toEqual([
      { type: "emoji", name: "wave", id: "123456789012345678", animated: true },
      { type: "text", text: " " },
      { type: "command", name: "rank", id: "123456789012345679" },
      { type: "text", text: " " },
      { type: "broadcast", name: "here" },
    ]);
    expect(tokenizeDiscordInline("***loud***")).toEqual([
      { type: "bold", children: [{ type: "italic", children: [{ type: "text", text: "loud" }] }] },
    ]);
  });

  it("shows escaped Markdown symbols as written", () => {
    expect(tokenizeDiscordInline("\\*not italic\\*")).toEqual([
      { type: "text", text: "*not italic*" },
    ]);
  });

  it("reads underscores as italics only at word edges", () => {
    expect(tokenizeDiscordInline("_soft_ and snake_case_name")).toEqual([
      { type: "italic", children: [{ type: "text", text: "soft" }] },
      { type: "text", text: " and snake_case_name" },
    ]);
  });
});
