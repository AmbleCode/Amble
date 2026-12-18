/**
 * Loads the Settings route modules before the first entry. Production web routes load through
 * React.lazy with an empty Suspense fallback, so the first visit otherwise paints a blank screen
 * while the route script is fetched. A failed preload is harmless: the route loads on entry.
 */
let requested = false;

export function preloadSettingsRoute(): void {
  if (requested) return;
  requested = true;
  void import("@/app/settings/[section]").catch(() => undefined);
  void import("@/app/settings/index").catch(() => undefined);
}
