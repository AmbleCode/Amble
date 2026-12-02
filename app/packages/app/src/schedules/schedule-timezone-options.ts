/**
 * Time-zone choices for the schedule form's presentation controls. The stored value stays an IANA
 * zone string on the existing cron cadence, so DST behavior is unchanged; this module only builds
 * the list a person picks from.
 */
const FALLBACK_TIME_ZONES = [
  "UTC",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Paris",
  "Africa/Johannesburg",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function readSupportedTimeZones(): string[] | null {
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] })
      .supportedValuesOf;
    if (typeof supported !== "function") {
      return null;
    }
    const zones = supported("timeZone");
    return Array.isArray(zones) ? zones : null;
  } catch {
    return null;
  }
}

/**
 * The curated common zones (including UTC, which `Intl.supportedValuesOf("timeZone")` omits),
 * plus the current/stored zone, plus every supported zone the runtime exposes. Sorted and
 * de-duplicated so the menu is stable and a common choice is never missing.
 */
export function buildTimeZoneOptions(
  current: string,
  supportedValues: () => string[] | null = readSupportedTimeZones,
): string[] {
  const zones = new Set<string>(FALLBACK_TIME_ZONES);
  const trimmedCurrent = current.trim();
  if (trimmedCurrent) {
    zones.add(trimmedCurrent);
  }
  const supported = supportedValues();
  if (supported) {
    for (const zone of supported) {
      const trimmed = zone.trim();
      if (trimmed) {
        zones.add(trimmed);
      }
    }
  }
  return [...zones].sort((left, right) => left.localeCompare(right));
}
