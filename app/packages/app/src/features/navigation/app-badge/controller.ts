import type { ActivityItem } from "@/features/navigation/activity/badge-source/index";
import { countBadge, resolveBadge, type BadgeHost, type DeliveredNotification } from "./model";
import type { createAppBadgeStore } from "./store";

export const BADGE_RECOUNT_DELAY_MS = 500;

export interface AppBadgeSources {
  /** Null while the saved computers are still loading: nothing may be cleared on that. */
  readHosts(): readonly BadgeHost[] | null;
  readItems(): readonly ActivityItem[];
  readDelivered(): Promise<readonly DeliveredNotification[]>;
  /** Resolves false when the system will not show a number. */
  show(count: number): Promise<boolean>;
}

export interface AppBadgeController {
  /** Count again shortly; a burst of changes counts once. */
  schedule(): void;
  /** Set the number again even if it has not changed, since a push may have changed it. */
  reapply(): void;
  dispose(): void;
}

export function createAppBadgeController(deps: {
  sources: AppBadgeSources;
  store: ReturnType<typeof createAppBadgeStore>;
  now?: () => number;
  onError?: () => void;
}): AppBadgeController {
  const { sources, store } = deps;
  const now = deps.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let shownCount: number | null = null;
  let running = false;
  let again = false;
  let force = false;

  async function show(count: number): Promise<void> {
    if (!force && count === shownCount) return;
    force = false;
    const shown = await sources.show(count);
    if (disposed) return;
    // A refusal is retried on the next recount.
    shownCount = shown ? count : null;
    store.getState().recordShown(shown);
  }

  async function recount(): Promise<void> {
    if (disposed || !store.persist.hasHydrated()) return;
    const hosts = sources.readHosts();
    if (!hosts) return;
    const delivered = await sources.readDelivered().catch(() => []);
    if (disposed) return;
    const { ledger, cleared } = store.getState();
    const resolution = resolveBadge({
      hosts,
      items: sources.readItems(),
      ledger,
      cleared,
      delivered,
      now: now(),
    });
    store.getState().record(resolution);
    await show(countBadge(resolution.chats, store.getState().mode));
  }

  async function run(): Promise<void> {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        await recount();
      } while (again);
    } catch {
      deps.onError?.();
    } finally {
      running = false;
    }
  }

  function schedule(): void {
    if (disposed || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      void run();
    }, BADGE_RECOUNT_DELAY_MS);
  }

  return {
    schedule,
    reapply() {
      force = true;
      schedule();
    },
    dispose() {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
