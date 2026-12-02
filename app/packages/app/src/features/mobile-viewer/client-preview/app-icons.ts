import { useEffect, useMemo } from "react";
import { PreviewAppIconSchema } from "@getpaseo/protocol/preview-app-icon";
import type { ClientPreviewBridge } from "./contracts";
import { rememberAppIcon, useCachedAppIcons } from "./app-icon-cache";

type Connection = Awaited<ReturnType<ClientPreviewBridge["connections"]>>[number];
/** Optional display lookup; old hosts and failed lookups retain the initials fallback. */
export function useViewerAppIcons(bridge: ClientPreviewBridge, connections: Connection[]) {
  const icons = useCachedAppIcons();
  useEffect(() => {
    if (!bridge.appIcon) return;
    let current = true;
    const pending = connections.filter((entry) => !entry.blocked);
    const worker = async () => {
      for (let entry = pending.shift(); entry; entry = pending.shift()) {
        if (!current) break;
        const connectionId = entry.connectionId;
        try {
          const value = await bridge.appIcon!({ connectionId });
          const icon = value === null ? null : PreviewAppIconSchema.parse(value);
          if (current) rememberAppIcon(connectionId, icon);
        } catch {
          console.warn("PREVIEW_APP_ICON_UNAVAILABLE");
        }
      }
    };
    void Promise.all(Array.from({ length: Math.min(4, pending.length) }, worker));
    return () => {
      current = false;
    };
  }, [bridge, connections]);
  return useMemo(
    () =>
      connections.map((entry) => ({
        ...entry,
        icon: entry.blocked
          ? null
          : Object.hasOwn(icons, entry.connectionId)
            ? icons[entry.connectionId]
            : (entry.icon ?? null),
      })),
    [connections, icons],
  );
}
