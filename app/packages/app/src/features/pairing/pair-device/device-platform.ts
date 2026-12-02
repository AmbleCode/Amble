type DevicePlatform = "apple" | "android" | "windows" | "linux";

const PLATFORM_NAMES: [DevicePlatform, RegExp][] = [
  ["apple", /\b(?:macos|mac os(?: x)?|os x|darwin|ios|ipados)\b/i],
  ["android", /\bandroid\b/i],
  ["windows", /\b(?:windows|win32)\b/i],
  ["linux", /\b(?:linux|ubuntu|debian|fedora)\b/i],
];

/** Saved grants have labels, not OS telemetry. Never use this presentation hint for authority. */
export function devicePlatformFromLabel(label: string): DevicePlatform | null {
  const matches = PLATFORM_NAMES.filter(([, pattern]) => pattern.test(label));
  if (matches.length === 1) return matches[0][0];
  if (matches.length > 1) return null;
  if (/\b(?:apple|mac|macbook|imac|iphone|ipad)\b/i.test(label)) return "apple";
  return null;
}
