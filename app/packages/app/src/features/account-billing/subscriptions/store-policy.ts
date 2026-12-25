const APPLE_STANDARD_EULA = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
const AMBLE_EULA_TEXT = "https://www.amblecode.com/legal/eula.txt";
// Catalogs and configuration written by earlier releases still carry the previous host's text URL.
const LEGACY_AMBLE_EULA_TEXT = "https://www.lyrestudio.net/legal/eula.txt";
const AMBLE_EULA = "https://www.amblecode.com/legal/eula.html";

/** Preserve explicit policy configuration and Apple's current App Store agreement.
 * A shared catalog carrying Apple's standard terms uses Amble's approved agreement on Android.
 */
export function nativeSubscriptionTermsUrl(platform: string, configuredUrl: string): string {
  return platform === "android" &&
    (configuredUrl === APPLE_STANDARD_EULA ||
      configuredUrl === AMBLE_EULA_TEXT ||
      configuredUrl === LEGACY_AMBLE_EULA_TEXT)
    ? AMBLE_EULA
    : configuredUrl;
}
