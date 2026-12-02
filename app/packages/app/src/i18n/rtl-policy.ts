import type { SupportedLocale } from "./locales";

// Amble: layout direction follows the resolved locale. Only Arabic is right-to-left today.
const RTL_LOCALES: ReadonlySet<SupportedLocale> = new Set<SupportedLocale>(["ar"]);

export function isRtlLocale(locale: SupportedLocale): boolean {
  return RTL_LOCALES.has(locale);
}

/** The subset of React Native's I18nManager that the policy uses. */
export interface LayoutDirectionManager {
  readonly isRTL: boolean;
  allowRTL: (allow: boolean) => void;
  forceRTL: (force: boolean) => void;
}

export interface LayoutDirectionResult {
  wantsRtl: boolean;
  /** True when the native layout direction in effect differs from the wanted one. */
  reloadRequired: boolean;
}

/**
 * Persist the wanted direction. React Native reads these flags when the native root
 * view is created, so a changed direction only takes effect after an app reload;
 * `manager.isRTL` keeps reporting the direction currently laid out.
 */
export function applyLayoutDirection(
  locale: SupportedLocale,
  manager: LayoutDirectionManager,
): LayoutDirectionResult {
  const wantsRtl = isRtlLocale(locale);
  // Clearing both flags for LTR locales also stops an RTL device language from
  // flipping the layout of an LTR app locale.
  manager.allowRTL(wantsRtl);
  manager.forceRTL(wantsRtl);
  return { wantsRtl, reloadRequired: manager.isRTL !== wantsRtl };
}
