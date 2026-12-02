/**
 * Layout audit shared by the extension size tests. A control is unreachable when part of it
 * lies outside an ancestor that clips without scrolling; content inside a scroller is reachable.
 */
export interface ClippedControl {
  label: string;
  axis: "x" | "y";
}

const CONTROLS =
  '[role="button"],[role="tab"],[role="menuitem"],[role="adjustable"],button,input,textarea';

function labelOf(element: Element): string {
  return (
    element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 40) ?? "unnamed"
  );
}

function scrolls(style: CSSStyleDeclaration, axis: "x" | "y"): boolean {
  const value = axis === "x" ? style.overflowX : style.overflowY;
  return value === "auto" || value === "scroll";
}

function visible(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
  }
  return true;
}

export function clippedControls(root: HTMLElement): ClippedControl[] {
  const bounds = root.getBoundingClientRect();
  const found: ClippedControl[] = [];
  for (const element of root.querySelectorAll(CONTROLS)) {
    if (!visible(element)) continue;
    const rect = element.getBoundingClientRect();
    for (const axis of ["x", "y"] as const) {
      const [start, end] = axis === "x" ? ["left", "right"] : ["top", "bottom"];
      const low = rect[start as "left"];
      const high = rect[end as "right"];
      let scrollable = false;
      for (let node = element.parentElement; node && node !== root; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (scrolls(style, axis)) {
          scrollable = true;
          break;
        }
        const overflow = axis === "x" ? style.overflowX : style.overflowY;
        if (overflow !== "hidden") continue;
        const clip = node.getBoundingClientRect();
        if (low < clip[start as "left"] - 1 || high > clip[end as "right"] + 1) {
          found.push({ label: labelOf(element), axis });
          scrollable = true;
          break;
        }
      }
      if (scrollable) continue;
      if (low < bounds[start as "left"] - 1 || high > bounds[end as "right"] + 1) {
        found.push({ label: labelOf(element), axis });
      }
    }
  }
  return found;
}

/** Elements that make the whole panel scroll sideways or spill past its right edge. */
export function overflowsHorizontally(root: HTMLElement): boolean {
  return root.scrollWidth > root.clientWidth + 1;
}

export function rectOfLabel(root: HTMLElement, label: string): DOMRect | null {
  const element = root.querySelector(`[aria-label="${label}"]`);
  return element && visible(element) ? element.getBoundingClientRect() : null;
}

/** Pressable things a finger would struggle with: under 28px in either direction. */
export function smallTargets(root: HTMLElement): string[] {
  const found: string[] = [];
  for (const element of root.querySelectorAll('[role="button"],[role="tab"],[role="menuitem"]')) {
    if (!visible(element)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width < 28 || rect.height < 28) {
      found.push(`${labelOf(element)} ${Math.round(rect.width)}x${Math.round(rect.height)}`);
    }
  }
  return [...new Set(found)];
}
