import { describe, expect, it } from "vite-plus/test";
import { securityTxt } from "./securityTxt.ts";

describe("security.txt", () => {
  it("names the contact, and expires within the year the RFC allows", () => {
    const builtAt = new Date("2026-12-28T10:00:00Z");
    const text = securityTxt("https://disblock.org", "security@example.com", builtAt);
    expect(text).toBe(
      [
        "Contact: mailto:security@example.com",
        "Expires: 2027-10-24T10:00:00.000Z",
        "Preferred-Languages: fr, en",
        "Canonical: https://disblock.org/.well-known/security.txt",
        "",
      ].join("\n"),
    );
  });
});
