// Created by Amble (2026-11-07, perf): background services that nothing in the first
// window depends on start after it is shown, so they no longer sit in the cold-start
// path between app ready and the first paint.

export interface PostWindowService {
  /** Stable name used in the failure report. */
  readonly name: string;
  readonly start: () => void;
}

export interface PostWindowServicesOptions {
  /** Defers each start to its own macrotask so a slow one cannot delay the next paint. */
  readonly defer?: (task: () => void) => void;
  readonly report: (name: string, error: unknown) => void;
}

/**
 * Starts every service in order. A failing service is reported and skipped: the window
 * is already on screen, so one background service must not take the application down
 * the way a throw before the window would.
 */
export function startPostWindowServices(
  services: readonly PostWindowService[],
  options: PostWindowServicesOptions,
): void {
  const defer = options.defer ?? ((task: () => void) => void setImmediate(task));
  for (const service of services) {
    defer(() => {
      try {
        service.start();
      } catch (error) {
        options.report(service.name, error);
      }
    });
  }
}
