import type { ViewFocusRegion } from "@getpaseo/protocol/browser-automation/view-focus";
import { frameDesktopRegion } from "@/features/agent-session/view-focus";

export const MIN_DESKTOP_ZOOM = 1;
export const MAX_DESKTOP_ZOOM = 4;

export function clampDesktopZoom(value: number): number {
  return Math.min(MAX_DESKTOP_ZOOM, Math.max(MIN_DESKTOP_ZOOM, value));
}

/** Keep the image under the gesture midpoint in place while scaling. */
export function zoomAroundPoint(
  current: { scale: number; x: number; y: number },
  nextScale: number,
  point: { x: number; y: number },
  size: { width: number; height: number },
) {
  const scale = clampDesktopZoom(nextScale);
  const ratio = scale / current.scale;
  const limitX = ((scale - 1) * size.width) / 2;
  const limitY = ((scale - 1) * size.height) / 2;
  return {
    scale,
    x: Math.max(-limitX, Math.min(limitX, point.x - ratio * (point.x - current.x))),
    y: Math.max(-limitY, Math.min(limitY, point.y - ratio * (point.y - current.y))),
  };
}

export function attachDesktopZoom(
  video: HTMLVideoElement,
  onChange: (scale: number) => void,
  /** True while fingers are sent to the computer as touch, so a pinch is theirs and not a zoom. */
  isSuspended: () => boolean = () => false,
): {
  setScale(scale: number): void;
  focusRegion(region: ViewFocusRegion): number | null;
  dispose(): void;
} {
  let view = { scale: 1, x: 0, y: 0 };
  let gesture: { distance: number; scale: number; point: { x: number; y: number } } | null = null;
  const bounds = () => video.parentElement!.getBoundingClientRect();
  const render = () => {
    video.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    onChange(view.scale);
  };
  const setScale = (scale: number) => {
    const rect = bounds();
    view = zoomAroundPoint(view, scale, { x: 0, y: 0 }, rect);
    render();
  };
  const midpoint = (touches: TouchList, rect: DOMRect) => ({
    x: (touches[0]!.clientX + touches[1]!.clientX) / 2 - rect.left - rect.width / 2,
    y: (touches[0]!.clientY + touches[1]!.clientY) / 2 - rect.top - rect.height / 2,
  });
  const distance = (touches: TouchList) =>
    Math.hypot(
      touches[0]!.clientX - touches[1]!.clientX,
      touches[0]!.clientY - touches[1]!.clientY,
    );
  const start = (event: TouchEvent) => {
    if (event.touches.length !== 2 || isSuspended()) return;
    gesture = {
      distance: distance(event.touches),
      scale: view.scale,
      point: midpoint(event.touches, bounds()),
    };
    event.preventDefault();
  };
  const move = (event: TouchEvent) => {
    if (!gesture || event.touches.length !== 2 || gesture.distance <= 0) return;
    const rect = bounds();
    const point = midpoint(event.touches, rect);
    view = zoomAroundPoint(
      view,
      (gesture.scale * distance(event.touches)) / gesture.distance,
      gesture.point,
      rect,
    );
    view.x += point.x - gesture.point.x;
    view.y += point.y - gesture.point.y;
    const limitX = ((view.scale - 1) * rect.width) / 2;
    const limitY = ((view.scale - 1) * rect.height) / 2;
    view.x = Math.max(-limitX, Math.min(limitX, view.x));
    view.y = Math.max(-limitY, Math.min(limitY, view.y));
    gesture.point = point;
    render();
    event.preventDefault();
  };
  const end = (event: TouchEvent) => {
    if (event.touches.length < 2) gesture = null;
  };
  video.style.transformOrigin = "center center";
  video.style.touchAction = "none";
  video.addEventListener("touchstart", start, { passive: false });
  video.addEventListener("touchmove", move, { passive: false });
  video.addEventListener("touchend", end);
  video.addEventListener("touchcancel", end);
  return {
    setScale,
    focusRegion(region) {
      const next = frameDesktopRegion(
        region,
        bounds(),
        { width: video.videoWidth, height: video.videoHeight },
        video.style.objectFit === "cover" ? "cover" : "contain",
      );
      if (!next) return null;
      gesture = null;
      view = next;
      render();
      return next.scale;
    },
    dispose: () => {
      video.removeEventListener("touchstart", start);
      video.removeEventListener("touchmove", move);
      video.removeEventListener("touchend", end);
      video.removeEventListener("touchcancel", end);
    },
  };
}
