/** Service names the Apps launcher already treats as a project's app, in preference order. */
export const PREVIEW_APP_SERVICE_NAMES = ["preview", "mobile", "frontend", "web", "dev"] as const;

interface ServiceEntry {
  scriptName: string;
  /** An explicit `app` marker on the script in paseo.json. */
  app?: boolean;
}

/**
 * Which services of one workspace are real previewable apps, so a backend, worker or
 * database service is not offered for sharing.
 *
 * 1. An explicit `app: true` or `app: false` on the script always wins.
 * 2. Otherwise a service with a launcher name (preview, mobile, frontend, web, dev) is an app.
 * 3. If nothing is an app by 1 or 2, unmarked services stay apps, as before this rule, so a
 *    project that never named an app keeps its sharing choices.
 *
 * Returns the names that are NOT apps.
 */
export function nonAppServiceNames(services: readonly ServiceEntry[]): Set<string> {
  const named = (name: string) => (PREVIEW_APP_SERVICE_NAMES as readonly string[]).includes(name);
  const isApp = (service: ServiceEntry) =>
    service.app === true || (service.app === undefined && named(service.scriptName));
  const anyApp = services.some(isApp);
  const excluded = new Set<string>();
  for (const service of services) {
    if (service.app === false) excluded.add(service.scriptName);
    else if (anyApp && !isApp(service)) excluded.add(service.scriptName);
  }
  return excluded;
}
