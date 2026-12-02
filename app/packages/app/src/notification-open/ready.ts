// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Hold a notification tap until startup navigation settles.

/** Routes that redirect during startup. Their final leaf must commit before a tap dispatches. */
export function isStartupIndexPath(pathname: string): boolean {
  return pathname === "/" || /^\/h\/[^/]+\/?$/.test(pathname);
}

export interface NavigationReadiness {
  hasRootNavigation: boolean;
  hostRegistryReady: boolean;
  lastSelectionHydrated: boolean;
  startupBlocked: boolean;
  pathname: string;
}

export function canDispatchNotificationTap(readiness: NavigationReadiness): boolean {
  return (
    readiness.hasRootNavigation &&
    readiness.hostRegistryReady &&
    readiness.lastSelectionHydrated &&
    !readiness.startupBlocked &&
    !isStartupIndexPath(readiness.pathname)
  );
}

/** Module scope: a root remount must not drop a tap that arrived before navigation was ready. */
export function createNavigationGate() {
  let ready = false;
  const waiters = new Set<() => void>();
  return {
    set(next: boolean) {
      ready = next;
      if (!ready) return;
      for (const resolve of waiters) resolve();
      waiters.clear();
    },
    whenReady(): Promise<void> {
      if (ready) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiters.add(resolve);
      });
    },
  };
}
