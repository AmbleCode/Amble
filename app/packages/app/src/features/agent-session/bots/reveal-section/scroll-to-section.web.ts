import type { RevealRefs } from "./scroll-to-section";

export type { RevealRefs };

/**
 * Scrolls the nearest scrolling ancestor so the section starts at its top. The browser knows that
 * ancestor, so a settings bar, a dialog and a compact sheet all work without handing in their
 * scroll views. Only that one element scrolls: `scrollIntoView` would also move the page around it.
 *
 * React Native Web replaces a scroll view element's own `scrollTo` with the React Native one, which
 * reads `{ y }`: a browser-style `{ top }` call is taken as zero and nothing moves. Call the
 * browser's method by name instead.
 */
export function scrollToSection({ target }: RevealRefs, animated: boolean): void {
  const section = target.current as unknown as HTMLElement | null;
  let scroller = section?.parentElement ?? null;
  while (scroller) {
    const overflow = getComputedStyle(scroller).overflowY;
    if (
      (overflow === "auto" || overflow === "scroll") &&
      scroller.scrollHeight > scroller.clientHeight
    )
      break;
    scroller = scroller.parentElement;
  }
  if (!section || !scroller) return;
  const offset = section.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  const top = scroller.scrollTop + offset;
  const scrollElement: (this: Element, options: ScrollToOptions) => void =
    Element.prototype.scrollTo;
  scrollElement.call(scroller, { top, behavior: animated ? "smooth" : "auto" });
}
