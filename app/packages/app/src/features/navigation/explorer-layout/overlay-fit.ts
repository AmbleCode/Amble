/**
 * Width style for a mobile overlay panel.
 *
 * The overlay is laid out inside the safe area, which can be narrower than the window (for
 * example the right inset on a foldable inner panel). A panel sized to the window width and
 * anchored to one edge then overflows its container and loses that edge. Every panel except the
 * wide left sidebar fills its container instead; the numeric window width still drives the
 * off-screen translate.
 */
export function resolveOverlayPanelWidth(input: {
  isLeft: boolean;
  isCompact: boolean;
  width: number;
}): number | "100%" {
  return !input.isLeft || input.isCompact ? "100%" : input.width;
}
