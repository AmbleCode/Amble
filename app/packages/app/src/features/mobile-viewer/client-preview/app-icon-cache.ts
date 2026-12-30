import { useEffect, useSyncExternalStore } from "react";
import { PreviewAppIconSchema, type PreviewAppIcon } from "@getpaseo/protocol/preview-app-icon";
import { projectIconCacheStorage } from "@/projects/icon-cache-storage";

const KEY = "@amble:shared-app-icons:v1";
let icons: Readonly<Record<string, PreviewAppIcon | null>> = {};
const listeners = new Set<() => void>();
let restored: Promise<void> | undefined;
let writes = Promise.resolve();
const snapshot = () => icons;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function publish(next: typeof icons) {
  icons = next;
  for (const listener of listeners) listener();
}
function restore() {
  restored ??= projectIconCacheStorage
    .getItem(KEY)
    .then((raw) => {
      const saved: Record<string, PreviewAppIcon | null> = {};
      if (raw)
        for (const [id, value] of Object.entries(JSON.parse(raw)).slice(0, 256)) {
          const parsed = PreviewAppIconSchema.nullable().safeParse(value);
          if (parsed.success) saved[id] = parsed.data;
        }
      publish({ ...saved, ...icons });
      return undefined;
    })
    .catch(() => console.warn("PREVIEW_APP_ICON_CACHE_UNAVAILABLE"));
  return restored;
}
export function useCachedAppIcons() {
  useEffect(() => {
    void restore();
  }, []);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
export function rememberAppIcon(connectionId: string, icon: PreviewAppIcon | null) {
  publish(Object.fromEntries(Object.entries({ ...icons, [connectionId]: icon }).slice(-256)));
  writes = writes
    .then(async () => {
      await restore();
      await projectIconCacheStorage.setItem(KEY, JSON.stringify(icons));
      return undefined;
    })
    .catch(() => console.warn("PREVIEW_APP_ICON_CACHE_UNAVAILABLE"));
}
