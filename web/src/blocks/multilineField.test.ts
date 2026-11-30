import { describe, expect, it } from "vite-plus/test";
import { FieldMultilineText, formatMultilinePreview } from "./multilineField.ts";

describe("FieldMultilineText", () => {
  it("formats line breaks cleanly and truncates long previews", () => {
    expect(formatMultilinePreview("Line 1\nLine 2\r\nLine 3")).toBe("Line 1 ↵ Line 2 ↵ Line 3");

    const long = "a".repeat(60);
    const preview = formatMultilinePreview(long, 20);
    expect(preview).toHaveLength(20);
    expect(preview.endsWith("…")).toBe(true);
  });

  it("constructs from JSON with custom Discord character limits", () => {
    const field = FieldMultilineText.fromJson({
      text: "Welcome!\nEnjoy your stay.",
      maxLength: 4096,
    });
    expect(field.maxLength).toBe(4096);
    expect(field.getValue()).toBe("Welcome!\nEnjoy your stay.");
    expect(field.getText()).toBe("Welcome! ↵ Enjoy your stay.");
  });
});
