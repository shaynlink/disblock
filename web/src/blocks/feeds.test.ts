// @vitest-environment jsdom
import * as Blockly from "blockly";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { registerBlocks } from "./blocks.ts";
import { openProgram } from "./fromProgram.ts";
import { generateProgram } from "./generate.ts";
import { loadProgram } from "./slotFields.ts";
import { validateWorkspace } from "./validate.ts";
import { simulateHandler } from "./simulate.ts";
import { parseFeed, parseXml, stringifyXml } from "./feeds.ts";
import type { Program } from "../types.ts";

beforeAll(() => registerBlocks());
const url = "https://example.org/news.xml";
const feedXml =
  '<feed xmlns="http://www.w3.org/2005/Atom"><title>Updates</title><link rel="hub" href="https://example.org/hub"/><entry><id>001</id><title>News &amp; events</title><link href="https://example.org/1"/></entry></feed>';
const input = {
  userName: "Ada",
  userId: "1",
  channelId: "2",
  channelName: "news",
  roleIds: [],
  options: {},
  variables: {},
  feedXml,
};
const program: Program = {
  handlers: [
    {
      trigger: { type: "rss_item", url, websub: true },
      actions: [
        {
          type: "set_variable",
          scope: "local",
          name: "article",
          value: { type: "rss_field", path: "title" },
        },
        { type: "send_message", channel_id: "333333333333333333", content: "{var:article}" },
        { type: "rss_subscription", url, enabled: false },
        { type: "rss_read", url, event_name: "loaded" },
        { type: "websub_publish", url, hub: "https://example.org/hub" },
      ],
    },
    {
      trigger: { type: "custom_event", name: "loaded" },
      actions: [
        {
          type: "set_variable",
          scope: "local",
          name: "link",
          value: { type: "custom_event_payload", path: { type: "text", value: "items[0].link" } },
        },
        { type: "send_message", channel_id: "333333333333333333", content: "{var:link}" },
        {
          type: "set_variable",
          scope: "local",
          name: "parsed",
          value: {
            type: "rss_parse",
            value: {
              type: "xml_stringify",
              value: { type: "xml_parse", value: { type: "text", value: feedXml } },
            },
          },
        },
      ],
    },
  ],
};
describe("feed blocks", () => {
  it("opens and regenerates all eight blocks with a connected event", () => {
    const state = openProgram(program, null);
    expect(state.incomplete).toEqual([]);
    const workspace = new Blockly.Workspace();
    try {
      loadProgram(state.workspace, workspace);
      expect(generateProgram(workspace).handlers).toEqual(program.handlers);
      expect(validateWorkspace(workspace).filter((i) => i.severity === "error")).toEqual([]);
    } finally {
      workspace.dispose();
    }
  });
  it("simulates the item and named result offline", () => {
    const result = simulateHandler(program, 0, input);
    expect(result.error).toBeNull();
    expect(result.messages.map((m) => m.content)).toEqual([
      "News & events",
      "https://example.org/1",
    ]);
    expect(result.actions.some((a) => a.type === "websub_publish")).toBe(true);
    expect(simulateHandler(program, 0, { ...input, feedXml: "<rss/>" }).error).toMatch(/RSS/);
  });
  it("preserves XML order, namespace, text and escaped attributes", () => {
    const xml = '<r xmlns:p="urn:p" a="&quot;">before<p:x>3 &amp; 4</p:x><![CDATA[<a>]]><p:x/></r>';
    const parsed = parseXml(xml);
    expect(parseXml(stringifyXml(parsed))).toEqual(parsed);
    expect(() => parseXml("<!DOCTYPE r><r/>")).toThrow();
    expect(() => stringifyXml({ name: 'x id="a"' })).toThrow();
    expect(parseFeed(feedXml).items[0]?.id).toBe("001");
    expect(
      parseFeed("<rss><channel><item><title>A</title><guid>new</guid></item></channel></rss>")
        .items[0]?.id,
    ).toBe("new");
  });
});
