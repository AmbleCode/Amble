import { useEffect } from "react";
import { scrollToSection, type RevealRefs } from "./scroll-to-section";

/** When to scroll, while a panel is still opening and its list is still loading. */
const REVEAL_DELAYS_MS = [60, 250, 600, 1200] as const;

/**
 * Brings a section into view once per request. The request is a number the caller raises each time
 * a person asks, and keeps unchanged otherwise: a value cleared after one render would cancel the
 * scroll before it ran. Zero asks for nothing.
 */
export function useRevealSection(request: number, refs: RevealRefs): void {
  const { target, content, scroll } = refs;
  useEffect(() => {
    if (!request) return undefined;
    // A sidebar that is still opening and a list that is still loading both change the height, so
    // scroll again as the layout settles rather than once after one delay.
    const timers = REVEAL_DELAYS_MS.map((delay, index) =>
      setTimeout(() => scrollToSection({ target, content, scroll }, index === 0), delay),
    );
    return () => {
      for (const timer of timers) clearTimeout(timer);
    };
  }, [request, target, content, scroll]);
}
