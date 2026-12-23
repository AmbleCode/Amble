import { useEffect, useRef, useCallback, type ReactNode } from "react";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { AppState } from "react-native";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { getPanelInstanceAttributes } from "@/panels/panel-instance-attributes";
import { collectPreviewTabResources } from "@/features/app-development/app-preview/resources/index";
import { getDesktopHost } from "@/desktop/host";
import { useBrowserStore } from "@/desktop/browser/store";
import { removeResidentBrowserWebview } from "@/desktop/browser/resident-webviews";
import {
  createPreviewIdleController,
  isIdlePreviewTab,
  PreviewIdleActivityProvider,
  previewIdleKey,
  schedulePreviewIdle,
  resolvePreviewInactivityPolicy,
  type PreviewInactivityPolicy,
  HostPreviewIdleSettingsObserver,
} from "@/features/preview-lifecycle/preview-idle";
import type { PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";
import { workspaceRef } from "@/workspace/ref";

/** Root-owned clocks survive tab eviction and workspace navigation on desktop and phone. */
export function WorkspacePreviewIdleHost({ children }: { children: ReactNode }) {
  const controllerRef = useRef<ReturnType<typeof createPreviewIdleController> | null>(null);
  const idleSettings = useRef(new Map<string, PreviewIdleSettings | undefined>());
  const syncRef = useRef<() => void>(() => {});
  const hostKeys = useWorkspaceLayoutStore((state) =>
    [...new Set(Object.keys(state.layoutByWorkspace).map((key) => key.slice(0, key.indexOf(":"))))]
      .sort()
      .join("\n"),
  );
  const settingsChanged = useCallback(
    (serverId: string, settings: PreviewIdleSettings | undefined) => {
      idleSettings.current.set(serverId, settings);
      syncRef.current();
    },
    [],
  );
  useEffect(() => {
    const entries = new Map<string, { workspaceKey: string; tabId: string }>();
    const policies = new Map<string, PreviewInactivityPolicy>();
    const browserKeys = new Map<string, string>();
    const controller = createPreviewIdleController({
      now: Date.now,
      schedule: schedulePreviewIdle,
      close: (key) => {
        const entry = entries.get(key);
        if (!entry) return;
        const store = useWorkspaceLayoutStore.getState();
        const layout = store.layoutByWorkspace[entry.workspaceKey];
        const tab =
          layout && collectAllTabs(layout.root).find((item) => item.tabId === entry.tabId);
        if (!tab || !isIdlePreviewTab(tab)) return;
        const separator = entry.workspaceKey.indexOf(":");
        const serverId = entry.workspaceKey.slice(0, separator);
        const workspaceId = entry.workspaceKey.slice(separator + 1);
        if (
          getPanelInstanceAttributes({
            workspace: workspaceRef(serverId, workspaceId),
            tabId: tab.tabId,
          }).modified
        )
          return false;
        for (const browserId of collectPreviewTabResources(tab).browserGuestIds) {
          useBrowserStore.getState().removeBrowser(browserId);
          removeResidentBrowserWebview(browserId);
          void getDesktopHost()?.browser?.unregisterWorkspaceBrowser?.(browserId);
        }
        store.closeTab(entry.workspaceKey, tab.tabId);
      },
    });
    controllerRef.current = controller;
    const sync = () => {
      entries.clear();
      browserKeys.clear();
      const previews = [];
      const currentKeys = new Set<string>();
      for (const [workspaceKey, layout] of Object.entries(
        useWorkspaceLayoutStore.getState().layoutByWorkspace,
      )) {
        for (const tab of collectAllTabs(layout.root)) {
          if (!isIdlePreviewTab(tab)) continue;
          const key = previewIdleKey(workspaceKey, tab.tabId);
          entries.set(key, { workspaceKey, tabId: tab.tabId });
          const workspaceId = workspaceKey.slice(workspaceKey.indexOf(":") + 1);
          for (const browserId of collectPreviewTabResources(tab).browserGuestIds)
            browserKeys.set(JSON.stringify([workspaceId, browserId]), key);
          currentKeys.add(key);
          const serverId = workspaceKey.slice(0, workspaceKey.indexOf(":"));
          const client = getHostRuntimeStore().getSnapshot(serverId)?.client;
          const route = client?.isConnected ? client.getConnectionRoute() : undefined;
          const identity = JSON.stringify(tab.target);
          let establishedRoute: "local" | "relay" | null = null;
          if (route) establishedRoute = route.type === "relay" ? "relay" : "local";
          const policy = resolvePreviewInactivityPolicy(
            {
              ownerIdentity: `${serverId}:${identity}`,
              establishedRoute,
              idleSettings: idleSettings.current.get(serverId),
            },
            policies.get(key),
          );
          policies.set(key, policy);
          previews.push({ key, identity, timeoutMs: policy.timeoutMs });
        }
      }
      for (const key of policies.keys()) if (!currentKeys.has(key)) policies.delete(key);
      controller.sync(previews);
    };
    syncRef.current = sync;
    sync();
    const unsubscribe = useWorkspaceLayoutStore.subscribe(sync);
    const unsubscribeRoute = getHostRuntimeStore().subscribeAll(sync);
    const unsubscribeInput = getDesktopHost()?.browser?.onUserInteraction?.((event) => {
      const key = browserKeys.get(JSON.stringify([event.workspaceId, event.browserId]));
      if (key) controller.activity(key);
    });
    const check = () => controller.check();
    const subscription = AppState.addEventListener("change", check);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", check);
    return () => {
      controllerRef.current = null;
      syncRef.current = () => {};
      unsubscribe();
      unsubscribeRoute();
      unsubscribeInput?.();
      subscription?.remove();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", check);
      controller.dispose();
    };
  }, []);
  const activity = useCallback((key: string) => controllerRef.current?.activity(key), []);
  return (
    <PreviewIdleActivityProvider value={activity}>
      {hostKeys
        ? hostKeys
            .split("\n")
            .map((serverId) => (
              <HostPreviewIdleSettingsObserver
                key={serverId}
                serverId={serverId}
                onChange={settingsChanged}
              />
            ))
        : null}
      {children}
    </PreviewIdleActivityProvider>
  );
}
