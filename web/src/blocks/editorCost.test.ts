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

  it("counts native iteration and bounded wrappers by their leaf effects", () => {
    expect(
      estimateEditorCost({
        handlers: [
          {
            trigger: { type: "member_join" },
            actions: [
              {
                type: "for_each_value",
                list: { type: "empty_list" },
                item_var: "item",
                index_var: "index",
                do: [{ type: "http_request", method: "get", url: "https://example.com/items" }],
              },
              {
                type: "parallel",
                actions: [
                  { type: "debug_log", message: "fanout" },
                  { type: "http_request", method: "get", url: "https://example.com/fanout" },
                ],
              },
              {
                type: "retry",
                attempts: 3,
                backoff_seconds: 1,
                actions: [
                  { type: "http_request", method: "get", url: "https://example.com/retry" },
                ],
              },
              {
                type: "action_timeout",
                seconds: 10,
                actions: [{ type: "trigger_typing", channel_id: "123456789012345678" }],
              },
              {
                type: "debounce",
                scope: "member",
                key: "typing",
                seconds: { type: "number", value: 5 },
                event_name: "after_typing",
                payload: { type: "empty_object" },
              },
            ],
          },
        ],
      }),
    ).toEqual({ httpRequests: 3, discordRequests: 1, delayedActions: 1 });
  });
});
