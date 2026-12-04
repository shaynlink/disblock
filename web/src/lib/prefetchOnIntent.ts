/** A pointer over a link, its focus from the keyboard, or a finger on it: a click may follow. */
const INTENT_EVENTS = ["pointerover", "focusin", "touchstart"] as const;

/**
 * Calls `prefetch` with the path of a same-origin link as soon as the visitor shows they may
 * follow it, once per path: the page's code then often arrives before the click does.
 * Returns a function that stops listening.
 */
export function prefetchOnIntent(prefetch: (pathname: string) => void): () => void {
  const prefetched = new Set<string>();
  const onIntent = (event: Event) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (
      !(link instanceof HTMLAnchorElement) ||
      link.origin !== window.location.origin ||
      prefetched.has(link.pathname)
    ) {
      return;
    }
    prefetched.add(link.pathname);
    prefetch(link.pathname);
  };

  for (const type of INTENT_EVENTS) {
    document.addEventListener(type, onIntent, { capture: true, passive: true });
  }
  return () => {
    for (const type of INTENT_EVENTS) {
      document.removeEventListener(type, onIntent, { capture: true });
    }
  };
}
