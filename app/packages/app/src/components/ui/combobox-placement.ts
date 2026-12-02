export type ComboboxDesktopPlacement = "top-start" | "bottom-start" | "bottom-end";

/**
 * Whether the desktop popover may flip to the opposite side when the preferred
 * side has no usable space.
 *
 * Web `bottom-start` callers need this so a picker near the viewport bottom opens
 * above instead of collapsing to a sliver. Web `top-start` callers use the
 * measured placement path and must not flip; the above-search path and native
 * keep their existing behavior.
 */
export function shouldFlipDesktopPlacement(
  isWeb: boolean,
  isDesktopAboveSearch: boolean,
  desktopPlacement: ComboboxDesktopPlacement,
): boolean {
  if (isDesktopAboveSearch) return false;
  return !isWeb || desktopPlacement === "bottom-start";
}
