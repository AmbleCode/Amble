/**
 * Whether a settings page may render on this device, and what a direct link to a
 * page that may not should do. Pure so the decision is testable without React.
 *
 * Hardware keyboard detection on the web only turns true after the first modifier
 * key event, so it cannot gate a deep link on desktop: the Electron app always has
 * a keyboard and always offers the page.
 */
export interface SectionAvailabilityFlags {
  desktopOnly?: boolean;
  webOnly?: boolean;
  hardwareKeyboardOnly?: boolean;
  /** Listed only where the optional Apple Watch companion module is present. */
  requiresWatchCompanion?: boolean;
}

export interface SectionAvailabilityContext {
  isDesktopApp: boolean;
  isWeb: boolean;
  hardwareKeyboardPresent: boolean;
  watchCompanionAvailable: boolean;
}

export type SectionAccess =
  /** Render the page. */
  | "available"
  /** Not on this kind of device: send the link to the nearest valid page. */
  | "redirect"
  /** Valid here, but no keyboard yet: the page itself explains why it is empty. */
  | "needs-keyboard";

export function resolveSectionAccess(
  item: SectionAvailabilityFlags,
  context: SectionAvailabilityContext,
): SectionAccess {
  if (item.desktopOnly && !context.isDesktopApp) return "redirect";
  if (item.webOnly && !context.isWeb) return "redirect";
  if (item.hardwareKeyboardOnly && !context.isDesktopApp && !context.hardwareKeyboardPresent) {
    return "needs-keyboard";
  }
  if (item.requiresWatchCompanion && !context.watchCompanionAvailable) return "redirect";
  return "available";
}

/** Rail visibility: a page that needs a keyboard is listed only once one is present. */
export function isSectionListed(
  item: SectionAvailabilityFlags,
  context: SectionAvailabilityContext,
): boolean {
  return resolveSectionAccess(item, context) === "available";
}

/** Where a link to an unavailable page lands. */
export const SECTION_REDIRECT_FALLBACK = "general";
