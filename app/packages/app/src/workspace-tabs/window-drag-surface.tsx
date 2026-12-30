import { useCallback, useLayoutEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  SplitDropPreview,
  SPLIT_DROP_EDGE_RATIO,
  type SplitDropZoneHover,
} from "@/components/split-drop-zone";
import { getOverlayRoot } from "@/lib/overlay-root";

const panesBySurface = new WeakMap<Element, HTMLElement>();
const edgeSize = `${SPLIT_DROP_EDGE_RATIO * 100}%`;
const edgeStyles: Record<string, CSSProperties> = {
  left: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: edgeSize,
    pointerEvents: "auto",
  },
  right: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: edgeSize,
    pointerEvents: "auto",
  },
  top: { position: "absolute", left: 0, top: 0, right: 0, height: edgeSize, pointerEvents: "auto" },
  bottom: {
    position: "absolute",
    left: 0,
    bottom: 0,
    right: 0,
    height: edgeSize,
    pointerEvents: "auto",
  },
};

export function resolveWindowTabDragSurface(target: EventTarget | null): HTMLElement | null {
  const surface =
    target instanceof Element ? target.closest("[data-workspace-tab-drag-surface]") : null;
  return surface ? (panesBySurface.get(surface) ?? null) : null;
}

function PaneDragSurface({
  element,
  bounds,
  preview,
  edgesOnly,
}: {
  element: HTMLElement;
  bounds: DOMRect;
  preview: SplitDropZoneHover | null;
  edgesOnly: boolean;
}) {
  const setSurface = useCallback(
    (surface: HTMLDivElement | null) => {
      if (surface) panesBySurface.set(surface, element);
    },
    [element],
  );
  const style = useMemo<CSSProperties>(
    () => ({
      position: "fixed",
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
      height: bounds.height,
      pointerEvents: edgesOnly ? "none" : "auto",
    }),
    [bounds, edgesOnly],
  );
  return (
    <div
      ref={setSurface}
      data-workspace-tab-drag-surface={element.dataset.workspacePaneId}
      aria-hidden="true"
      style={style}
    >
      <SplitDropPreview paneId={element.dataset.workspacePaneId!} preview={preview} />
      {edgesOnly
        ? Object.entries(edgeStyles).map(([edge, edgeStyle]) => (
            <div key={edge} style={edgeStyle} />
          ))
        : null}
    </div>
  );
}

/** The top of the pane's message box, when it sits in the lower half of the pane. A file
 * dropped there is attached to the message, so the split edges must stop above it. */
function composerTop(element: HTMLElement, pane: DOMRect): number | undefined {
  for (const composer of element.querySelectorAll('[data-testid="message-input-root"]')) {
    const rect = composer.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && rect.top > pane.top + pane.height / 2) return rect.top;
  }
  return undefined;
}

/** Guests live outside the pane DOM and swallow host drag/pointer events. Keep them mounted
 * and place scoped drop targets in the existing overlay plane for the drag's lifetime. */
export function WindowTabDragSurface({
  active,
  route,
  preview,
  edgesOnly = false,
}: {
  active: boolean;
  route: string;
  preview: SplitDropZoneHover | null;
  edgesOnly?: boolean;
}) {
  const [panes, setPanes] = useState<Array<{ element: HTMLElement; bounds: DOMRect }>>([]);
  useLayoutEffect(() => {
    if (!active) {
      setPanes((current) => (current.length ? [] : current));
      return;
    }
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>("[data-window-tab-pane]"),
    ).filter((element) => element.dataset.windowTabPane === route);
    const measure = () => {
      setPanes(
        elements.flatMap((element) => {
          const rect = element.getBoundingClientRect();
          const row = element.querySelector("[data-workspace-tab-row]")?.getBoundingClientRect();
          const top = Math.max(0, rect.top, row?.bottom ?? rect.top);
          const left = Math.max(0, rect.left);
          const right = Math.min(window.innerWidth, rect.right);
          // Only file drags use bare edges; tabs have no business in the message box.
          const composer = edgesOnly ? composerTop(element, rect) : undefined;
          const bottom = Math.min(window.innerHeight, composer ?? rect.bottom);
          return right > left && bottom > top
            ? [{ element, bounds: new DOMRect(left, top, right - left, bottom - top) }]
            : [];
        }),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    elements.forEach((element) => observer.observe(element));
    window.addEventListener("resize", measure);
    document.addEventListener("scroll", measure, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      document.removeEventListener("scroll", measure, true);
    };
  }, [active, edgesOnly, route]);

  if (!active) return null;
  return createPortal(
    panes.map(({ element, bounds }) => (
      <PaneDragSurface
        key={element.dataset.workspacePaneId}
        element={element}
        bounds={bounds}
        preview={preview}
        edgesOnly={edgesOnly}
      />
    )),
    getOverlayRoot(),
  );
}
