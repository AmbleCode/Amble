/**
 * Split-display segments for web and Expo web content. Pure functions, no React.
 * Copy this folder into the app (for example `src/split-display/`).
 */
export interface Segment {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Arrangement = "single" | "side-by-side" | "stacked";

export interface WindowSegments {
  /** The visible screens in CSS px, in reading order. One entry on an ordinary display. */
  segments: Segment[];
  split: boolean;
  arrangement: Arrangement;
  /** Gap between the two screens along the fold, in CSS px. 0 for a continuous folding display. */
  hinge: number;
}

/** The slice of `window` this module reads, so it can be tested without a browser. */
export interface SegmentWindow {
  innerWidth: number;
  innerHeight: number;
  viewport?: { segments?: ArrayLike<Segment> | null } | null;
  addEventListener(type: "resize", listener: () => void): void;
  removeEventListener(type: "resize", listener: () => void): void;
  matchMedia?(query: string): {
    addEventListener(type: "change", listener: () => void): void;
    removeEventListener(type: "change", listener: () => void): void;
  };
}

const SEGMENT_QUERIES = ["(horizontal-viewport-segments: 2)", "(vertical-viewport-segments: 2)"];

export function fullViewport(width: number, height: number): Segment[] {
  return [{ x: 0, y: 0, width, height }];
}

export function describeSegments(segments: Segment[]): WindowSegments {
  const [first, second] = segments;
  if (!first || !second) {
    return { segments, split: false, arrangement: "single", hinge: 0 };
  }
  const sideBySide = second.x >= first.x + first.width && second.y < first.y + first.height;
  return {
    segments,
    split: true,
    arrangement: sideBySide ? "side-by-side" : "stacked",
    hinge: Math.max(
      0,
      sideBySide ? second.x - (first.x + first.width) : second.y - (first.y + first.height),
    ),
  };
}

export function readViewportSegments(win: SegmentWindow): Segment[] {
  const reported = win.viewport?.segments;
  if (reported && reported.length > 1) {
    return Array.from(reported, ({ x, y, width, height }) => ({ x, y, width, height }));
  }
  return fullViewport(win.innerWidth, win.innerHeight);
}

/** Calls `listener` when the fold appears, disappears or turns, and on every resize. */
export function subscribeViewportSegments(win: SegmentWindow, listener: () => void): () => void {
  const queries = win.matchMedia ? SEGMENT_QUERIES.map((query) => win.matchMedia!(query)) : [];
  for (const query of queries) query.addEventListener("change", listener);
  win.addEventListener("resize", listener);
  return () => {
    for (const query of queries) query.removeEventListener("change", listener);
    win.removeEventListener("resize", listener);
  };
}

export function sameSegments(a: Segment[], b: Segment[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (item, index) =>
        item.x === b[index].x &&
        item.y === b[index].y &&
        item.width === b[index].width &&
        item.height === b[index].height,
    )
  );
}
