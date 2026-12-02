/**
 * Split-display (fold) geometry for device-size presets. Pure model: the preview overlay, the
 * desktop emulation request and the developer guide all derive from these numbers.
 *
 * `vertical` means the fold line runs top to bottom, so the screens sit side by side
 * (Surface Duo held like a book). Rotating the viewport turns the fold line with it.
 */
export interface DeviceFold {
  orientation: "vertical" | "horizontal";
  /** CSS px of the fold that no screen shows. 0 for a continuous flexible display. */
  hingeWidth: number;
  /** `dual-screen`: two panels with a physical gap. `flexible`: one panel that creases. */
  kind: "dual-screen" | "flexible";
}

export interface FoldRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FoldLayout {
  orientation: DeviceFold["orientation"];
  /** The screens, in reading order. Always two. */
  segments: [FoldRect, FoldRect];
  /** The fold itself; zero-sized along its axis when `hingeWidth` is 0. */
  hinge: FoldRect;
  /** Chrome DevTools Protocol `Emulation.setDeviceMetricsOverride.displayFeature`. */
  displayFeature: { orientation: DeviceFold["orientation"]; offset: number; maskLength: number };
}

export const MAX_HINGE_FRACTION = 0.25;

/**
 * Resolve the fold for a viewport of the given size. `nativeWidth`/`nativeHeight` are the preset's
 * own dimensions; a viewport with them swapped is the rotated device, so the fold turns too.
 * Returns null for a viewport that is neither the preset nor its rotation (a custom size), because
 * a fold position cannot be assumed for it.
 */
export function resolveFoldLayout(
  fold: DeviceFold,
  native: { width: number; height: number },
  viewport: { width: number; height: number },
): FoldLayout | null {
  const upright = viewport.width === native.width && viewport.height === native.height;
  const rotated = viewport.width === native.height && viewport.height === native.width;
  if (!upright && !rotated) return null;
  let orientation = fold.orientation;
  if (rotated) orientation = fold.orientation === "vertical" ? "horizontal" : "vertical";
  const span = orientation === "vertical" ? viewport.width : viewport.height;
  const hinge = Math.max(0, Math.min(fold.hingeWidth, Math.floor(span * MAX_HINGE_FRACTION)));
  const offset = Math.floor((span - hinge) / 2);
  const second = span - offset - hinge;
  if (orientation === "vertical") {
    return {
      orientation,
      segments: [
        { x: 0, y: 0, width: offset, height: viewport.height },
        { x: offset + hinge, y: 0, width: second, height: viewport.height },
      ],
      hinge: { x: offset, y: 0, width: hinge, height: viewport.height },
      displayFeature: { orientation, offset, maskLength: hinge },
    };
  }
  return {
    orientation,
    segments: [
      { x: 0, y: 0, width: viewport.width, height: offset },
      { x: 0, y: offset + hinge, width: viewport.width, height: second },
    ],
    hinge: { x: 0, y: offset, width: viewport.width, height: hinge },
    displayFeature: { orientation, offset, maskLength: hinge },
  };
}
