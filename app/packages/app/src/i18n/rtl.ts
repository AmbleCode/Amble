import type { SupportedLocale } from "./locales";
import type { LayoutDirectionResult } from "./rtl-policy";

// Web and desktop (Electron) have no native layout-direction flags; rtl.native.ts
// supplies the iOS/Android implementation. Returning "no reload" keeps those builds
// from claiming a direction change this module did not make.
export function syncNativeLayoutDirection(_locale: SupportedLocale): LayoutDirectionResult {
  return { wantsRtl: false, reloadRequired: false };
}
