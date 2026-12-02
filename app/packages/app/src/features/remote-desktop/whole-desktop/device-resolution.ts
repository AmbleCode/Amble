import {
  supportsVirtualDisplaySelection,
  type StreamVirtualDisplayCapability,
  type StreamVirtualDisplayMode,
  type StreamVirtualDisplaySelection,
} from "@getpaseo/protocol/whole-desktop";

/** Convert the receiving device's logical screen measurement into physical pixels. */
export function devicePixelResolution(screen: { width: number; height: number; scale: number }) {
  if (
    ![screen.width, screen.height, screen.scale].every(
      (value) => Number.isFinite(value) && value > 0,
    )
  )
    return null;
  const width = Math.round(screen.width * screen.scale);
  const height = Math.round(screen.height * screen.scale);
  return Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0
    ? { width, height }
    : null;
}

/** Prefer the requesting screen's pixels, using only modes the host advertises. */
export function defaultVirtualDisplaySelection(
  capability: StreamVirtualDisplayCapability,
  screen: { width: number; height: number; scale: number },
): StreamVirtualDisplaySelection | undefined {
  const size = devicePixelResolution(screen);
  if (size) {
    const exact = capability.modes.find(
      (mode) => mode.width === size.width && mode.height === size.height,
    );
    if (exact) return exact;
    const custom = { kind: "custom" as const, ...size, refreshHz: 60 };
    if (supportsVirtualDisplaySelection(capability, custom)) return custom;
  }
  if (capability.automaticMode === true) return { kind: "automatic" };
  if (!size) return capability.modes[0];
  // Compare relative dimensions so neither a large screen nor one axis dominates.
  const distance = (mode: { width: number; height: number }) =>
    (mode.width / size.width - 1) ** 2 + (mode.height / size.height - 1) ** 2;
  return capability.modes.reduce<StreamVirtualDisplayMode | undefined>(
    (best, mode) => (!best || distance(mode) < distance(best) ? mode : best),
    undefined,
  );
}
