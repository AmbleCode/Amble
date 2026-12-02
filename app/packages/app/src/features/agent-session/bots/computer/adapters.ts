import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { getIsElectron } from "@/constants/platform";
import { useBrowserStore } from "@/desktop/browser/store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import type {
  BotsComputerClient,
  BotsComputerSourceChoice,
  BotsComputerTarget,
} from "./controller";
import { selectBotsDeviceBrowsers, selectBotsHostBrowser } from "./sources";
import { supportsBotsHostBrowser } from "../host-capabilities";

/** A missing or throwing capability read means "not advertised", never an exception. */
function hostBrowserAdvertised(serverId: string) {
  try {
    return supportsBotsHostBrowser(serverId);
  } catch {
    return false;
  }
}

/** Native tabs on this device (Electron) plus, for a capable host, its own headless browser. */
export function botsDeviceBrowsers(target: BotsComputerTarget): BotsComputerSourceChoice[] {
  return [
    ...botsNativeBrowsers(target),
    ...selectBotsHostBrowser(hostBrowserAdvertised(target.binding.serverId)),
  ];
}

function botsNativeBrowsers(target: BotsComputerTarget): BotsComputerSourceChoice[] {
  if (
    !getIsElectron() ||
    !target.binding.workspaceId ||
    !useBrowserStore.persist.hasHydrated() ||
    !useWorkspaceLayoutStore.persist.hasHydrated()
  )
    return [];
  const key = buildWorkspaceTabPersistenceKey({
    serverId: target.binding.serverId,
    workspaceId: target.binding.workspaceId,
  });
  if (!key) return [];
  const ids = useWorkspaceLayoutStore
    .getState()
    .getWorkspaceTabs(key)
    .flatMap((tab) => (tab.target.kind === "browser" ? [tab.target.browserId] : []));
  return selectBotsDeviceBrowsers(ids, useBrowserStore.getState().browsersById);
}

/** Read-only projection of existing client APIs; this adapter creates no session. */
export function botsComputerClient(
  client: DaemonClient,
  supports: (feature: "streamWholeDesktop" | "streamRemoteApp") => boolean,
  terminalsAvailable: () => boolean = () => true,
): BotsComputerClient {
  return {
    async workspaces(cursor) {
      const result = await client.fetchWorkspaces({
        includeBackground: true,
        page: { limit: 200, ...(cursor ? { cursor } : {}) },
      });
      if (result.pageInfo.hasMore && !result.pageInfo.nextCursor)
        throw new Error("SONG_COMPUTER_DIRECTORY_CHANGED");
      return {
        items: result.entries
          .filter((entry) => !entry.internal && !entry.archivingAt)
          .map((entry) => ({
            id: entry.id,
            name: entry.name,
            projectName: entry.projectDisplayName,
          })),
        nextCursor: result.pageInfo.hasMore ? result.pageInfo.nextCursor : null,
      };
    },
    async sources() {
      const work = [
        supports("streamWholeDesktop")
          ? client.getDesktopStatus().then((result) => {
              if (!supports("streamWholeDesktop"))
                throw new Error("SONG_COMPUTER_SOURCE_UNAVAILABLE");
              const native = result.availability;
              return native.available && native.protocol === "native"
                ? (native.screens ?? []).map((screen) => ({
                    source: { kind: "desktop" as const, screenId: screen.id },
                    label: screen.label,
                    available: true,
                  }))
                : [];
            })
          : Promise.resolve([]),
        supports("streamRemoteApp")
          ? client.listStreamApps().then((result) => {
              if (!supports("streamRemoteApp")) throw new Error("SONG_COMPUTER_SOURCE_UNAVAILABLE");
              return result.sources.map((source) => ({
                source: { kind: "host-app" as const, sourceId: source.sourceId },
                label: `Quick Access · ${source.title}`,
                available: source.available !== false,
              }));
            })
          : Promise.resolve([]),
      ];
      const settled = await Promise.allSettled(work);
      const items: BotsComputerSourceChoice[] = [];
      const notes: string[] = [];
      settled.forEach((result, index) => {
        if (result.status === "fulfilled") items.push(...result.value);
        else
          notes.push(
            index === 0
              ? "Desktop sources could not be checked. Reconnect and refresh. SONG_COMPUTER_DESKTOP_UNAVAILABLE"
              : "Quick Access sources could not be checked. Reconnect and refresh. SONG_COMPUTER_APPS_UNAVAILABLE",
          );
      });
      if (!supports("streamWholeDesktop"))
        notes.push("Native desktop selection is unavailable on this computer.");
      if (!supports("streamRemoteApp"))
        notes.push("Quick Access app selection is unavailable on this computer.");
      return { items, notes };
    },
    async terminals(workspaceId) {
      if (!terminalsAvailable()) throw new Error("SONG_COMPUTER_TERMINAL_UNAVAILABLE");
      const result = await client.listTerminals(undefined, undefined, { workspaceId });
      if (!terminalsAvailable()) throw new Error("SONG_COMPUTER_TERMINAL_UNAVAILABLE");
      return result.terminals.map((terminal) => ({
        id: terminal.id,
        name: terminal.title || terminal.name,
        workspaceId: terminal.workspaceId,
      }));
    },
  };
}
