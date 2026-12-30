// @vitest-environment jsdom
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { translated } from "../i18n/catalog.ts";
import { APP_COPY } from "../lib/i18nCopy.ts";
import { I18nContext } from "../lib/useI18n.ts";
import type { Bot, Statement } from "../types.ts";
import { FlowSimulator } from "./FlowSimulator.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const BOT: Bot = {
  id: "1",
  application_id: "1",
  name: "Bot",
  avatar: null,
  enabled: true,
  status: "online",
  status_detail: null,
  status_detail_fr: null,
  token_rejected: false,
  presence: { status: "online", activity_type: "playing", activity_text: "" },
  created_at: "2026-01-01T00:00:00Z",
  interactions_verified_at: null,
  suspension: null,
};

describe("FlowSimulator", () => {
  let container: HTMLElement;
  let root: Root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined;
  });

  function openContext(actions: Statement[]): string {
    act(() =>
      root.render(
        <I18nContext.Provider
          value={{ locale: "en", setLocale: () => {}, copy: translated(APP_COPY, "app", "en") }}
        >
          <FlowSimulator
            bot={BOT}
            program={{ handlers: [{ trigger: { type: "member_join" }, actions }] }}
          />
        </I18nContext.Provider>,
      ),
    );
    act(() => container.querySelector<HTMLElement>('button[aria-expanded="false"]')?.click());
    return container.textContent;
  }

  it("offers a mock HTTP response when a request is nested in any container", () => {
    const request: Statement = { type: "http_request", method: "get", url: "https://example.com" };
    expect(
      openContext([{ type: "retry", attempts: 2, backoff_seconds: 1, actions: [request] }]),
    ).toContain("Mock HTTP response");
  });

  it("does not offer one without a request", () => {
    const text = openContext([{ type: "transaction", actions: [{ type: "stop" }] }]);
    expect(text).toContain("Context");
    expect(text).not.toContain("Mock HTTP response");
  });
});
