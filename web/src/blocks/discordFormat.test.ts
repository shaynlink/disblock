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
});
