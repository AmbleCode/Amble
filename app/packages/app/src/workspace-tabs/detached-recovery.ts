import { z } from "zod";
import { getDesktopHost } from "@/desktop/host";
import { useBrowserStore } from "@/desktop/browser/store";
import { BrowserIndexStateSchema } from "@/desktop/browser/store/state";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { WorkspaceLayoutPersistedStateSchema } from "@/stores/workspace-layout-storage";
import { parseHostWorkspaceRouteFromPathname } from "@/utils/host-routes";
import { DETACHED_RECOVERY_PREFIX } from "./detached-window-storage";
import { buildWorkspaceTabPersistenceKey } from "./model";

const SnapshotSchema = z.strictObject({
  version: z.literal(1),
  route: z.string(),
  stores: z.record(z.string(), z.string()),
});

function readState<T>(raw: string | undefined, schema: z.ZodType<T>): T | null {
  if (!raw) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(raw).state);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function readSnapshot(raw: string) {
  try {
    const snapshot = SnapshotSchema.parse(JSON.parse(raw));
    const scope = parseHostWorkspaceRouteFromPathname(snapshot.route);
    const key = scope && buildWorkspaceTabPersistenceKey(scope);
    const layouts = readState(
      snapshot.stores["workspace-layout-state"],
      WorkspaceLayoutPersistedStateSchema,
    );
    if (!key || !layouts || Object.keys(layouts.layoutByWorkspace).some((saved) => saved !== key))
      return null;
    const layout = layouts.layoutByWorkspace[key];
    if (!layout) return null;
    const browsers = readState(snapshot.stores["workspace-browser-store"], BrowserIndexStateSchema);
    return { key, tabs: collectAllTabs(layout.root), browsers };
  } catch {
    return null;
  }
}

async function flushRecoveredState() {
  const browser = useBrowserStore.persist.getOptions();
  const layout = useWorkspaceLayoutStore.persist.getOptions();
  if (
    !browser.name ||
    !layout.name ||
    !browser.storage ||
    !browser.partialize ||
    !layout.storage ||
    !layout.partialize
  ) {
    throw new Error("AMBLE_DETACHED_RECOVERY_UNAVAILABLE");
  }
  // Keep the journal until both existing persistence owners have committed.
  await browser.storage.setItem(browser.name, {
    state: browser.partialize(useBrowserStore.getState()),
    version: browser.version,
  });
  await layout.storage.setItem(layout.name, {
    state: layout.partialize(useWorkspaceLayoutStore.getState()),
    version: layout.version,
  });
}

async function hydrateRecoveryStores() {
  if (!useWorkspaceLayoutStore.persist.hasHydrated())
    await useWorkspaceLayoutStore.persist.rehydrate();
  if (!useBrowserStore.persist.hasHydrated()) await useBrowserStore.persist.rehydrate();
  if (!useWorkspaceLayoutStore.persist.hasHydrated() || !useBrowserStore.persist.hasHydrated()) {
    throw new Error("AMBLE_DETACHED_RECOVERY_UNAVAILABLE");
  }
}

/** Main identifies live detached windows; their state must stay with those windows. */
export async function recoverClosedDetachedWindows(
  cancelled = () => false,
  persist = flushRecoveredState,
): Promise<void> {
  const bridge = getDesktopHost()?.window;
  if (typeof window === "undefined" || bridge?.detachedTabToken || !bridge?.activeDetachedTabs)
    return;
  const active = new Set(await bridge.activeDetachedTabs());
  if (cancelled()) return;
  await hydrateRecoveryStores();
  const keys = Object.keys(window.localStorage).filter((key) =>
    key.startsWith(DETACHED_RECOVERY_PREFIX),
  );
  for (const recordKey of keys) {
    if (cancelled()) return;
    if (active.has(recordKey.slice(DETACHED_RECOVERY_PREFIX.length))) continue;
    const raw = window.localStorage.getItem(recordKey);
    const snapshot = raw && readSnapshot(raw);
    if (!snapshot) continue;
    const browserState = useBrowserStore.getState();
    const browserRecords = { ...browserState.browsersById };
    let complete = true;
    const tabs = snapshot.tabs.filter((tab) => {
      if (tab.target.kind !== "browser") return true;
      const id = tab.target.browserId;
      const record = browserRecords[id] ?? snapshot.browsers?.browsersById[id];
      if (!record || record.browserId !== id || record.profilePartition) {
        complete = false;
        return false;
      }
      browserRecords[id] = record;
      return true;
    });
    useBrowserStore.setState({ browsersById: browserRecords });
    useWorkspaceLayoutStore.getState().acceptReattachedTabs(
      snapshot.key,
      tabs.map((tab) => ({ tab })),
    );
    await persist();
    if (complete && !cancelled() && window.localStorage.getItem(recordKey) === raw) {
      window.localStorage.removeItem(recordKey);
    }
  }
}
