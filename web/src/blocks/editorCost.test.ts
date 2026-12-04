import { describe, expect, it } from "vite-plus/test";
import { estimateEditorCost } from "./editorCost.ts";

describe("estimateEditorCost", () => {
  it("counts external calls through nested branches while leaving local state free", () => {
    expect(
      estimateEditorCost({
        handlers: [
          {
            trigger: { type: "member_join" },
            actions: [
              {
                type: "set_variable",
                scope: "guild",
                name: "count",
                value: { type: "number", value: 1 },
              },
              {
                type: "if",
                condition: { type: "boolean", value: true },
                then: [{ type: "http_request", method: "get", url: "https://example.com" }],
                else: [{ type: "send_message", channel_id: "1", content: "Hi" }],
              },
            ],
          },
        ],
      }),
    ).toEqual({ httpRequests: 1, discordRequests: 1, delayedActions: 0 });
  });
});
