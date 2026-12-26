import type { StreamSource } from "@getpaseo/protocol/remote-desktop";

/**
 * The saved choice is empty until the person decides. Empty follows the default: the row is on
 * whenever there are Quick Access apps to show.
 */
export function isAppRowSwitchOn(saved: boolean | null, hasApps: boolean): boolean {
  return saved ?? hasApps;
}

/** The row shows nothing without apps, whatever was saved. */
export function isAppRowVisible(saved: boolean | null, sources: readonly StreamSource[] | null) {
  return (saved ?? true) && (sources?.length ?? 0) > 0;
}

/** Quick Access apps in the order the computer lists them, which is the order they were saved. */
export function appRowSources(sources: readonly StreamSource[] | null): StreamSource[] {
  return sources ? [...sources] : [];
}
