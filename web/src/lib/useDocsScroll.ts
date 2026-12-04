import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import type { PublicPageKind } from "../data/publicRoutes.ts";

/** How far below the viewport's top a heading counts as reached: the header plus some air. */
const ACTIVE_SECTION_OFFSET = 120;

/**
 * The section being read, for the table of contents: the last heading that has scrolled past
 * the sticky header, or the last one once the page bottom is reached.
 */
export function useActiveSection(ids: readonly string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);

  useEffect(() => {
    const headings = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
    if (headings.length === 0) {
      return;
    }

    let frame = 0;
    const update = () => {
      frame = 0;
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let current = headings[0];
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= ACTIVE_SECTION_OFFSET) {
          current = heading;
        }
      }
      setActive((atBottom ? headings.at(-1) : current)?.id ?? null);
    };
    const schedule = () => {
      if (frame === 0) {
        frame = requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ids]);

  return active;
}

/**
 * Client-side navigation does not scroll to a #fragment: scroll to it, and open it when it is
 * a collapsed answer. `page` reruns it when the same fragment is followed to another page.
 */
export function useScrollToHash(page: PublicPageKind): void {
  const location = useLocation();
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) {
      return;
    }
    const target = document.getElementById(id);
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
    }
    target?.scrollIntoView({ block: "start" });
  }, [location.hash, page]);
}
