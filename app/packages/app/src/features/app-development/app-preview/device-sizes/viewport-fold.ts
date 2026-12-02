import { DEVICE_SIZE_PRESETS } from "./catalog";
import { resolveFoldLayout, type FoldLayout } from "./fold";

/**
 * The fold for a fixed preview viewport, or null. A viewport matches a fold preset at its own size
 * or rotated; a custom size gets no fold because its position cannot be assumed.
 */
export function foldLayoutForViewport(
  viewport: { mode: "responsive" } | { mode: "fixed"; width: number; height: number },
): FoldLayout | null {
  if (viewport.mode !== "fixed") return null;
  for (const preset of DEVICE_SIZE_PRESETS) {
    if (!preset.fold || preset.width === null || preset.height === null) continue;
    const layout = resolveFoldLayout(
      preset.fold,
      { width: preset.width, height: preset.height },
      viewport,
    );
    if (layout) return layout;
  }
  return null;
}
