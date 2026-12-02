/** Owner-local numeric view state. No document bytes, globals, storage or host authority. */
export const VIEWPORT_LIMITS = {
  pages: 500,
  media: 64,
  offset: 10_000_000,
  time: 31_536_000,
  message: 65_536,
} as const;
export interface MediaPosition {
  index: number;
  time: number;
  paused: boolean;
  volume: number;
  muted: boolean;
  rate: number;
}
export interface ViewportSnapshot {
  zoom: number | null;
  /** Authored coordinates, before zoom. */
  x: number;
  y: number;
  media: MediaPosition[];
}
export interface ViewportEvent {
  type: "viewport.ready" | "viewport.state" | "viewport.released";
  sourceId: string;
  revision: number;
  scale: number;
  viewport: ViewportSnapshot;
}
export const emptyViewport = (): ViewportSnapshot => ({ zoom: null, x: 0, y: 0, media: [] });
const finite = (value: unknown, minimum: number, maximum: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum;
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
export const validZoom = (value: unknown): value is number | null =>
  value === null || finite(value, 0.01, 2);
function readMedia(value: unknown): MediaPosition | null {
  if (
    !object(value) ||
    !Number.isInteger(value.index) ||
    !finite(value.index, 0, VIEWPORT_LIMITS.media - 1) ||
    !finite(value.time, 0, VIEWPORT_LIMITS.time) ||
    typeof value.paused !== "boolean" ||
    !finite(value.volume, 0, 1) ||
    typeof value.muted !== "boolean" ||
    !finite(value.rate, 0.25, 4)
  )
    return null;
  return {
    index: value.index,
    time: value.time,
    paused: value.paused,
    volume: value.volume,
    muted: value.muted,
    rate: value.rate,
  };
}
export function readViewport(value: unknown): ViewportSnapshot | null {
  if (
    !object(value) ||
    !validZoom(value.zoom) ||
    !finite(value.x, 0, VIEWPORT_LIMITS.offset) ||
    !finite(value.y, 0, VIEWPORT_LIMITS.offset) ||
    !Array.isArray(value.media) ||
    value.media.length > VIEWPORT_LIMITS.media
  )
    return null;
  const media: MediaPosition[] = [],
    seen = new Set<number>();
  for (const item of value.media) {
    const position = readMedia(item);
    if (!position || seen.has(position.index)) return null;
    seen.add(position.index);
    media.push(position);
  }
  return { zoom: value.zoom, x: value.x, y: value.y, media };
}
export function readViewportEvent(value: unknown): ViewportEvent | null {
  if (typeof value === "string") {
    if (value.length > VIEWPORT_LIMITS.message) return null;
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (
    !object(value) ||
    !["viewport.ready", "viewport.state", "viewport.released"].includes(String(value.type)) ||
    typeof value.sourceId !== "string" ||
    value.sourceId.length > 128 ||
    !Number.isInteger(value.revision) ||
    !finite(value.revision, 0, 1_000_000_000) ||
    !finite(value.scale, 0.01, 2)
  )
    return null;
  const viewport = readViewport(value.viewport);
  return viewport
    ? {
        type: value.type as ViewportEvent["type"],
        sourceId: value.sourceId,
        revision: value.revision,
        scale: value.scale,
        viewport,
      }
    : null;
}
export function sameViewport(left: ViewportSnapshot | null, right: ViewportSnapshot): boolean {
  return (
    left !== null &&
    left.zoom === right.zoom &&
    left.x === right.x &&
    left.y === right.y &&
    left.media.length === right.media.length &&
    left.media.every((item, index) => {
      const other = right.media[index];
      return (
        item.index === other.index &&
        item.time === other.time &&
        item.paused === other.paused &&
        item.volume === other.volume &&
        item.muted === other.muted &&
        item.rate === other.rate
      );
    })
  );
}
export function createViewportState() {
  const positions = new Map<string, ViewportSnapshot>();
  return {
    read(key: string): ViewportSnapshot {
      return positions.get(key) ?? emptyViewport();
    },
    write(key: string, value: ViewportSnapshot): boolean {
      const parsed = readViewport(value);
      if (!parsed || (!positions.has(key) && positions.size >= VIEWPORT_LIMITS.pages)) return false;
      positions.set(key, parsed);
      return true;
    },
    clear() {
      positions.clear();
    },
  };
}
export type ViewportState = ReturnType<typeof createViewportState>;
export interface ViewportSurfaceProps {
  /** Complete sanitized inert body, from an admitted local producer. */
  body: string;
  width: number;
  enabled: boolean;
  sourceId: string;
  viewport: ViewportSnapshot;
  onChange(viewport: ViewportSnapshot, scale: number): void;
}

export interface RenderActivity {
  signal?: AbortSignal;
  isActive?: () => boolean;
}
export function requireRenderActive(activity: RenderActivity) {
  if (activity.signal?.aborted || activity.isActive?.() === false) {
    const error = new Error("Document rendering was cancelled");
    error.name = "AbortError";
    throw error;
  }
}
/** Tear down producer-owned media/images, including a third-party renderer's late output. */
export function disposeRenderedResources(root: HTMLElement) {
  for (const element of root.querySelectorAll<HTMLMediaElement>("audio,video")) {
    element.pause();
    element.removeAttribute("src");
    for (const source of element.querySelectorAll("source")) source.removeAttribute("src");
    element.load();
  }
  for (const image of root.querySelectorAll("img,image")) {
    image.removeAttribute("src");
    image.removeAttribute("href");
    image.removeAttribute("xlink:href");
  }
  root.replaceChildren();
}
