// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { prefetchOnIntent } from "./prefetchOnIntent.ts";

function link(href: string): HTMLAnchorElement {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.append(document.createElement("span"));
  document.body.append(anchor);
  return anchor;
}

let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  document.body.replaceChildren();
});

describe("prefetchOnIntent", () => {
  it("prefetches a same-origin link's path once, from a pointer over any of its content", () => {
    const prefetch = vi.fn();
    stop = prefetchOnIntent(prefetch);
    const pricing = link("/fr/pricing/#plans");

    pricing.firstElementChild?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    pricing.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(prefetch.mock.calls).toEqual([["/fr/pricing/"]]);
  });

  it("prefetches on keyboard focus and on touch", () => {
    const prefetch = vi.fn();
    stop = prefetchOnIntent(prefetch);

    link("/help/").dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    link("/templates/").dispatchEvent(new Event("touchstart", { bubbles: true }));
    expect(prefetch.mock.calls).toEqual([["/help/"], ["/templates/"]]);
  });

  it("leaves links to other sites, and stops when asked", () => {
    const prefetch = vi.fn();
    stop = prefetchOnIntent(prefetch);

    link("https://discord.com/developers").dispatchEvent(
      new Event("pointerover", { bubbles: true }),
    );
    stop();
    link("/pricing/").dispatchEvent(new Event("pointerover", { bubbles: true }));
    expect(prefetch).not.toHaveBeenCalled();
  });
});
