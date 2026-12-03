import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { Keyboard, Platform } from "react-native";
import { useRouter } from "expo-router";
import { presentWorkspacePreview } from "@/features/mobile-viewer/client-preview";
import { resumeNativeDesktopSession } from "@/features/remote-desktop/whole-desktop/viewing/index";
import {
  useAppTargetPreferences,
  useAppTargetPreferencesReady,
} from "@/features/mobile-viewer/app-launcher";
import { createNativePreviewTabTarget } from "@/features/app-development/app-preview/native/index";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { usePanelStore } from "@/stores/panel-store";
import { useToast } from "@/contexts/toast-context";
import type { ActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useMobileToolsState } from "./tools-state";

/** Navigation resumes an existing view. Explicit start actions retain their own owners. */
export function useResumeViewAction(
  selection: ActiveWorkspaceSelection | null,
  appTabId?: string,
  expanded = true,
) {
  const serverId = selection?.serverId;
  const workspaceId = selection?.workspaceId;
  const ready = useAppTargetPreferencesReady();
  const target = useAppTargetPreferences((state) =>
    serverId ? state.byHost[serverId] : undefined,
  );
  const router = useRouter();
  const toast = useToast();
  const scopeKey = JSON.stringify([serverId, workspaceId, target, ready, appTabId, expanded]);
  const entry = useMemo(() => ({ scopeKey }), [scopeKey]);
  const lifecycle = useRef({ generation: 0, pending: false, mounted: true, entry });
  useLayoutEffect(() => {
    const state = lifecycle.current;
    state.mounted = true;
    state.entry = entry;
    state.generation++;
    state.pending = false;
    return () => {
      state.mounted = false;
      state.generation++;
      state.pending = false;
    };
  }, [entry]);
  return useCallback(() => {
    const state = lifecycle.current;
    if (
      !state.mounted ||
      state.entry !== entry ||
      !ready ||
      !serverId ||
      !workspaceId ||
      state.pending
    )
      return;
    const request = ++state.generation;
    state.pending = true;
    const current = () => state.mounted && state.entry === entry && state.generation === request;
    Keyboard.dismiss();
    void (async () => {
      if (target?.kind === "desktop") {
        if (!resumeNativeDesktopSession(serverId))
          router.push({ pathname: "/remote-desktop", params: { serverId } });
        return;
      }
      if (target?.kind === "host-app") {
        // Saved-app streams retain their separate source/grant owner. Show its chooser
        // rather than silently opening a replacement window or starting capture.
        router.push({ pathname: "/remote-desktop", params: { serverId } });
        return;
      }
      const workspaceKey = `${serverId}:${workspaceId}`;
      const store = useWorkspaceLayoutStore.getState();
      const tab = appTabId
        ? store.getWorkspaceTabs(workspaceKey).find((candidate) => candidate.tabId === appTabId)
        : undefined;
      if (tab?.target.kind === "native_preview") {
        usePanelStore.getState().showMobileAgent();
        store.focusTab(workspaceKey, tab.tabId);
        return;
      }
      if (target?.kind === "native-preview") {
        usePanelStore.getState().showMobileAgent();
        const retained = store
          .getWorkspaceTabs(workspaceKey)
          .find((candidate) => candidate.target.kind === "native_preview");
        const tabId =
          retained?.tabId ??
          store.openTab({
            workspaceKey,
            target: createNativePreviewTabTarget(),
            intent: "new",
          });
        if (tabId) store.focusTab(workspaceKey, tabId);
        return;
      }
      if (
        Platform.OS !== "web" &&
        (await presentWorkspacePreview({ serverId, workspaceId }, { expanded }))
      )
        return;
      if (!current()) return;
      const currentTab = appTabId
        ? store.getWorkspaceTabs(workspaceKey).find((candidate) => candidate.tabId === appTabId)
        : undefined;
      if (currentTab) {
        usePanelStore.getState().showMobileAgent();
        store.focusTab(workspaceKey, currentTab.tabId);
      } else useMobileToolsState.getState().open(serverId, workspaceId);
    })()
      .catch(() => {
        if (current())
          toast.error(
            "PREVIEW_LAUNCH_FAILED: Preview could not open. Check the service and host connection.",
          );
      })
      .finally(() => {
        if (current()) state.pending = false;
      });
  }, [ready, serverId, workspaceId, target, router, toast, appTabId, expanded, entry]);
}
