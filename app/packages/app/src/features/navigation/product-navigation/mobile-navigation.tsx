import { useCallback, useEffect, useMemo, useRef } from "react";
import { Alert, Keyboard, Platform } from "react-native";
import { usePathname, useRouter } from "expo-router";
import {
  collectAllTabs,
  FOCUSED_PANE_PLACEMENT,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { matchesPreviewScript, workspaceViewTabs } from "./workspace-view";
import { useToast } from "@/contexts/toast-context";
import { useHostRuntimeClient, useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { usePanelStore } from "@/stores/panel-store";
import {
  navigateToWorkspace,
  useLastWorkspaceSelection,
} from "@/stores/navigation-active-workspace-store";
import {
  MobileAppTargetPicker,
  listProjectPreviewOptions,
  useAppTargetPreferences,
  useAppTargetPreferencesReady,
} from "@/features/mobile-viewer/app-launcher";
import type { AppTargetPreference } from "@/features/mobile-viewer/app-launcher";
import { reportOrFallback } from "@/features/remote-desktop/remote-viewing-allowance";
import { useStudioStartup, type AppStartupFailure } from "./studio-startup";
import { useSidebarWorkspacesList } from "@/hooks/use-sidebar-workspaces-list";
import { useMobileHostSelection } from "@/stores/mobile-host-selection-store";
import { useWorkspace } from "@/stores/session-store-hooks";
import { useWorkspaceViewActions, type WorkspaceViewSelection } from "./view-actions-store";
import { selectDeveloperWorkspaceFromHosts } from "./developer-selection";
import { parseHostWorkspaceRouteFromPathname } from "@/utils/host-routes";
import { useMobileToolsState } from "./tools-state";
import { presentMissingAppGuide } from "./missing-app-guide";
import {
  phonePreviewV1Unavailable,
  PHONE_PROJECT_PREVIEW_V1_MESSAGE,
} from "@/features/mobile-viewer/client-preview";
import {
  isSpecificAppStreamAvailable,
  REMOTE_APP_IOS_V1_MESSAGE,
} from "@/features/remote-desktop/remote-app";
import { usePreviewDefaultScript } from "@/features/app-development/app-preview";
import { createNativePreviewTabTarget } from "@/features/app-development/app-preview/native/index";
import { selectPreviewService } from "@/utils/preview-service-selection";

function canOpenMobileAppTarget(
  serverId: string | null,
  ready: boolean,
  kind: string | undefined,
  hasProjectPreview: boolean,
): boolean {
  if (!serverId || !ready) return false;
  if (kind === undefined || kind === "project-preview" || kind === "native-preview")
    return hasProjectPreview;
  return true;
}

function useStudioConnection(target: { serverId: string; workspaceId: string } | null) {
  const serverId = target?.serverId ?? "";
  const workspace = useWorkspace(serverId, target?.workspaceId ?? "");
  const { scriptName } = usePreviewDefaultScript(serverId, workspace?.projectId ?? null);
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const nativePreviewSupported = useHostFeature(serverId, "nativePreviewTabs");
  const previews = listProjectPreviewOptions(workspace?.scripts ?? []);
  return {
    client,
    connected,
    workspaceLoaded: !!workspace,
    projectId: workspace?.projectId ?? null,
    nativePreviewSupported,
    hasAppService: previews.length > 0,
    service: selectPreviewService(previews, scriptName),
    preferredScriptName: previews.some((script) => script.scriptName === scriptName)
      ? scriptName
      : undefined,
  };
}

/** Reuse the workspace's retained simulator tab instead of reserving a second one. */
function findRetainedNativePreview(target: { serverId: string; workspaceId: string }) {
  const layout =
    useWorkspaceLayoutStore.getState().layoutByWorkspace[
      `${target.serverId}:${target.workspaceId}`
    ];
  return layout
    ? collectAllTabs(layout.root).find((tab) => tab.target.kind === "native_preview")
    : undefined;
}

/** The destination sheet, opened from the Play menu's App row rather than from a chevron. */
function useAppTargetPicker(serverId: string | null, target: { workspaceId: string } | null) {
  const workspaceId = target?.workspaceId ?? null;
  const visible = useWorkspaceViewActions((state) => state.targetPickerOpen);
  const setVisible = useWorkspaceViewActions((state) => state.setTargetPickerOpen);
  return useMemo(
    () => (
      <MobileAppTargetPicker
        serverId={serverId}
        workspaceId={workspaceId}
        compact
        hideTrigger
        visible={visible}
        onVisibleChange={setVisible}
      />
    ),
    [serverId, workspaceId, visible, setVisible],
  );
}

/**
 * Toasts for a failed app start. A refused viewing channel reads as a disconnect or a bare
 * code; when a Free host refused remote viewing (local network only), the notice replaces the toast and
 * every other failure keeps its own message.
 */
function useStartupErrorReporter(target: { serverId: string } | null | undefined) {
  const serverId = target?.serverId;
  const toast = useToast();
  const showToast = useCallback(
    (failure: AppStartupFailure) => {
      if (failure.code === "PREVIEW_ACCESS_DENIED" || failure.code === "PREVIEW_ACCESS_REVOKED")
        toast.error(
          "App preview access is unavailable. Check this device's access to the computer.",
        );
      else if (
        failure.code === "PREVIEW_CONNECTION_TIMEOUT" ||
        failure.code === "PREVIEW_START_TIMEOUT"
      )
        toast.error(
          `The app preview timed out during ${failure.stage}. Check the computer connection and retry.`,
        );
      else toast.error(`Unable to open the app preview during ${failure.stage}. ${failure.code}`);
    },
    [toast],
  );
  return useCallback(
    (failure: AppStartupFailure) => {
      const refusal =
        failure.stage !== "service-start" &&
        (failure.code === "PREVIEW_PAID_REQUIRED" || failure.code === "PREVIEW_DISCONNECTED");
      if (!refusal) showToast(failure);
      else
        void reportOrFallback({ surface: "preview", code: failure.code, serverId }, () =>
          showToast(failure),
        );
    },
    [serverId, showToast],
  );
}

/** Which Views row to tick: only on the Studio/Agent panel, and the simulator apart from the app. */
function publishedSelection(
  views: ReturnType<typeof workspaceViewTabs>,
  panel: string | null,
): WorkspaceViewSelection {
  if (panel !== "agent") return null;
  if (views.selected === "app" && views.app?.target.kind === "native_preview")
    return "native-preview";
  return views.selected;
}

export function MobileProductNavigation() {
  const router = useRouter();
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const selectedServerIds = useMobileHostSelection((state) => state.serverIds);
  const reconcileHosts = useMobileHostSelection((state) => state.reconcile);
  // The persist middleware makes store actions return the storage write (a
  // Promise), so the effect must not hand that value to React as a cleanup.
  useEffect(() => {
    void reconcileHosts(serverIds);
  }, [reconcileHosts, serverIds]);
  const hostFilters = useMemo(() => [...selectedServerIds], [selectedServerIds]);
  const { workspacePlacements } = useSidebarWorkspacesList({ hostFilters });
  const panel = usePanelStore((state) => state.mobilePanel.target);
  const lastWorkspace = useLastWorkspaceSelection();
  const pathname = usePathname();
  // The workspace on screen is the one its Views belong to. The remembered workspace and the host
  // filter only decide it away from a workspace route, so an empty filter or a stale memory can no
  // longer leave the Play menu without its Views.
  const routeWorkspace = useMemo(() => parseHostWorkspaceRouteFromPathname(pathname), [pathname]);
  const studioTarget = useMemo(
    () =>
      routeWorkspace ??
      selectDeveloperWorkspaceFromHosts(selectedServerIds, lastWorkspace, workspacePlacements),
    [routeWorkspace, selectedServerIds, lastWorkspace, workspacePlacements],
  );
  const appServerId = studioTarget?.serverId ?? selectedServerIds[0] ?? null;
  const appTargetPicker = useAppTargetPicker(appServerId, studioTarget);
  const appTargetReady = useAppTargetPreferencesReady();
  const appTarget = useAppTargetPreferences((state) =>
    appServerId ? state.byHost[appServerId] : undefined,
  );
  const {
    client: studioClient,
    connected: studioConnected,
    workspaceLoaded: studioWorkspaceLoaded,
    projectId: studioProjectId,
    nativePreviewSupported: studioNativePreviewSupported,
    hasAppService: studioHasAppService,
    service: studioService,
    preferredScriptName,
  } = useStudioConnection(studioTarget);
  const toast = useToast();
  const reportStartupError = useStartupErrorReporter(studioTarget);
  const revealPreviewTerminal = useCallback(
    (terminalId: string) => {
      if (!studioTarget) return;
      useWorkspaceLayoutStore.getState().openTab({
        workspaceKey: `${studioTarget.serverId}:${studioTarget.workspaceId}`,
        target: { kind: "terminal", terminalId },
        placement: FOCUSED_PANE_PLACEMENT,
        intent: "reveal",
      });
    },
    [studioTarget],
  );
  const {
    start: startApp,
    cancel: cancelStudio,
    pending: openingApp,
  } = useStudioStartup({
    enabled: true,
    selectedServerIds,
    serverId: studioTarget?.serverId,
    workspaceId: studioTarget?.workspaceId,
    scriptName: studioService?.scriptName,
    resumeScriptName: preferredScriptName,
    client: studioClient,
    connected: studioConnected,
    onError: reportStartupError,
    onPreviewTerminalAvailable: revealPreviewTerminal,
  });
  const workspaceKey = studioTarget ? `${studioTarget.serverId}:${studioTarget.workspaceId}` : "";
  const layout = useWorkspaceLayoutStore((state) => state.layoutByWorkspace[workspaceKey]);
  const lastViews = useRef<{ workspaceKey: string; agentId?: string; appId?: string } | null>(null);
  const remembered = lastViews.current?.workspaceKey === workspaceKey ? lastViews.current : null;
  const views = workspaceViewTabs(layout, remembered?.agentId, remembered?.appId);
  useEffect(() => {
    lastViews.current = { workspaceKey, agentId: views.agent?.tabId, appId: views.app?.tabId };
  }, [workspaceKey, views.agent?.tabId, views.app?.tabId]);
  useEffect(() => {
    if (panel === "agent-list") cancelStudio();
  }, [panel, cancelStudio]);
  const openNativePreviewApp = useCallback(() => {
    if (!studioTarget) return;
    if (!studioNativePreviewSupported || !studioProjectId) {
      toast.error("Native preview is unavailable for this workspace.");
      return;
    }
    Keyboard.dismiss();
    cancelStudio();
    usePanelStore.getState().showMobileAgent();
    const retained = findRetainedNativePreview(studioTarget);
    navigateToWorkspace({
      ...studioTarget,
      target: retained?.target ?? createNativePreviewTabTarget(),
      preserveFocusedTab: true,
    });
  }, [cancelStudio, studioNativePreviewSupported, studioProjectId, studioTarget, toast]);
  const openTarget = useCallback(
    (saved: AppTargetPreference) => {
      if (!appTargetReady || !appServerId) return;
      if (saved.kind === "native-preview") {
        openNativePreviewApp();
        return;
      }
      const chosen = saved;
      if (chosen.kind === "host-app" && !isSpecificAppStreamAvailable(Platform.OS)) {
        toast.error(REMOTE_APP_IOS_V1_MESSAGE);
        return;
      }
      if (chosen.kind !== "project-preview") {
        Keyboard.dismiss();
        cancelStudio();
        router.push({
          pathname: "/remote-desktop",
          params: {
            serverId: appServerId,
            open: chosen.kind,
            ...(chosen.kind === "host-app" ? { sourceId: chosen.sourceId } : {}),
            ...(chosen.kind === "desktop" && chosen.screenId ? { screenId: chosen.screenId } : {}),
          },
        });
        return;
      }
      if (phonePreviewV1Unavailable(Platform.OS, "project")) {
        toast.error(PHONE_PROJECT_PREVIEW_V1_MESSAGE);
        return;
      }
      if (!studioTarget) return;
      Keyboard.dismiss();
      usePanelStore.getState().showMobileAgent();
      navigateToWorkspace({ ...studioTarget, preserveFocusedTab: true });
      if (views.app && matchesPreviewScript(views.app, preferredScriptName))
        useWorkspaceLayoutStore.getState().focusTab(workspaceKey, views.app.tabId);
      else {
        if (studioWorkspaceLoaded && !studioHasAppService) {
          const openSetup = () =>
            useMobileToolsState.getState().open(studioTarget.serverId, studioTarget.workspaceId);
          presentMissingAppGuide({
            native: Platform.OS !== "web",
            alert: Alert.alert,
            showToast: toast.show,
            openSetup,
          });
          return;
        }
        void startApp();
      }
    },
    [
      appTargetReady,
      appServerId,
      openNativePreviewApp,
      cancelStudio,
      router,
      studioTarget,
      workspaceKey,
      views.app,
      preferredScriptName,
      studioWorkspaceLoaded,
      studioHasAppService,
      toast,
      startApp,
    ],
  );
  const app = useCallback(
    () => openTarget(appTarget ?? { kind: "project-preview" }),
    [openTarget, appTarget],
  );
  // A destination chosen in the sheet opens here, after the render that carries its saved choice.
  const pendingOpen = useWorkspaceViewActions((state) => state.pendingOpen);
  useEffect(() => {
    if (!pendingOpen) return;
    useWorkspaceViewActions.getState().clearPendingOpen();
    openTarget(pendingOpen);
  }, [pendingOpen, openTarget]);
  const selected = publishedSelection(views, studioTarget ? panel : null);
  const hasAppTarget = canOpenMobileAppTarget(
    appServerId,
    appTargetReady,
    appTarget?.kind,
    !!studioTarget,
  );
  const hasWorkspace = !!studioTarget;
  const opensDesktop = appTarget?.kind === "desktop";
  const publish = useWorkspaceViewActions((state) => state.publish);
  useEffect(() => {
    publish({
      selected,
      hasWorkspace,
      hasAppTarget,
      openingApp,
      opensDesktop,
      openApp: app,
      hasNativePreview: !!studioTarget && studioNativePreviewSupported && !!studioProjectId,
      openNativePreview: openNativePreviewApp,
    });
  }, [
    publish,
    selected,
    hasWorkspace,
    hasAppTarget,
    openingApp,
    opensDesktop,
    app,
    studioTarget,
    studioNativePreviewSupported,
    studioProjectId,
    openNativePreviewApp,
  ]);
  useEffect(() => () => publish(null), [publish]);
  // Navigation is the Play menu's Views block now; this host keeps the startup, resume and
  // destination-sheet lifecycle that used to live in the bottom dock, and renders only the sheet.
  return appTargetPicker;
}
