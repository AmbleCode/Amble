// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { AgentTabControlBar } from "@/features/agent-session/agent-browser-preview";
import { Globe } from "lucide-react-native";
import invariant from "tiny-invariant";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { BrowserPane } from "@/desktop/browser/pane";
import { usePaneContext, usePaneFocus } from "@/panels/pane-context";
import {
  definePanel,
  type PanelDescriptor,
  type PanelIconProps,
  type PanelDescriptorContext,
} from "@/panels/panel-registry";
import { browserTabLabel } from "@/panels/tab-labels";
import { previewSizeKey, useBrowserStore, type PreviewSizeScope } from "@/desktop/browser/store";
import { isUnreachableLocalPreviewError } from "./unreachable-preview-error";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useWorkspaceDirectory, useWorkspace } from "@/stores/session-store-hooks";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { useIsLocalDaemon, useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { getIsElectron } from "@/constants/platform";
import { getDesktopHost } from "@/desktop/host";
import { selectPreviewService } from "@/utils/preview-service-selection";
import { generateMessageId } from "@/types/stream";
import {
  StudioToolbar,
  RemoteStudioSession,
  RemoteStudioStatus,
  resolveStoredStudioServiceTarget,
  getStudioPreviewBridge,
  useStudioCorner,
  useStudioExpansion,
  isStudioTab,
  usePreviewTargetName,
  parsePreviewViewport,
  PreviewStartPanel,
  UnifiedPreviewFrame,
  readUnifiedPreviewState,
  withUnifiedPreviewLayout,
  withAutoStarted,
  usePreviewDefaultScript,
  usePreviewDefaultScriptHydrated,
  usePreviewTabStateWriter,
  useStudioPreviewStarting,
  PreviewSplash,
  usePreviewSplashVisible,
  useDetectedPreviewLayout,
  withUnifiedPreviewNativeId,
  withNativeSelected,
  type PreviewLayout,
  type PreviewSide,
  type UnifiedScriptSurfaceProps,
} from "@/features/app-development/app-preview";
import { NativePreviewScreen } from "@/features/app-development/app-preview/native/index";
import { readRemoteAppTarget } from "@/features/remote-desktop/remote-app/target";
import { RemoteAppViewer } from "@/features/remote-desktop/remote-app/viewer";

function asJsonObject(state: JsonValue | undefined) {
  return state && typeof state === "object" && !Array.isArray(state) ? state : null;
}

/** A deferred preview waits at the start screen until the person starts an app. */
function isDeferredPreview(
  studio: boolean,
  state: ReturnType<typeof asJsonObject>,
  hasRemoteTarget: boolean,
) {
  return studio && state?.awaitingStart === true && !hasRemoteTarget;
}

/** A remote Studio target only counts when it still names this workspace. */
function resolveRemoteStudioTarget(input: {
  remote: unknown;
  serverId: string;
  workspaceId: string;
}) {
  const { remote, serverId, workspaceId } = input;
  if (!remote || typeof remote !== "object" || Array.isArray(remote)) return null;
  const record = remote as Record<string, unknown>;
  if (
    record.serverId !== serverId ||
    record.workspaceId !== workspaceId ||
    typeof record.scriptName !== "string"
  )
    return null;
  const initialPath = record.initialPath;
  return {
    serverId,
    workspaceId,
    scriptName: record.scriptName,
    ...(typeof initialPath === "string" ? { initialPath } : {}),
  };
}

function resolvePerClientService(
  perClientInstancesSupported: boolean,
  scripts: readonly WorkspaceScriptPayload[],
  serviceScriptName: string | null | undefined,
  preferredName?: string,
) {
  if (!perClientInstancesSupported) return null;
  const service = resolveSharedPreviewService(scripts, serviceScriptName, preferredName);
  return service?.backendMode === "per-client" ? service : null;
}

/** `null` means this preview is an unmanaged page; absent means "the workspace's service". */
function resolveServiceScriptName(
  state: ReturnType<typeof asJsonObject>,
): string | null | undefined {
  const stored = state?.serviceScriptName;
  if (stored === null) return null;
  return typeof stored === "string" ? stored : undefined;
}

function resolveSharedPreviewService(
  scripts: readonly WorkspaceScriptPayload[] | undefined,
  serviceScriptName: string | null | undefined,
  preferredName?: string,
) {
  if (serviceScriptName === null) return null;
  const available = scripts ?? [];
  if (serviceScriptName === undefined) return selectPreviewService(available, preferredName);
  return available.find((script) => script.scriptName === serviceScriptName);
}

/** Keeps a supervised preview service alive while its guest is being used. */
function usePreviewInteractionKeepAlive(input: {
  studio: boolean;
  browserId: string;
  workspaceId: string;
  runtimeClient: ReturnType<typeof useHostRuntimeClient>;
  ownsSupervisedService: boolean;
  sharedPreviewService: ReturnType<typeof resolveSharedPreviewService>;
}) {
  const { studio, browserId, workspaceId, runtimeClient, ownsSupervisedService } = input;
  const sharedPreviewService = input.sharedPreviewService;
  useEffect(() => {
    if (!studio || !ownsSupervisedService || !runtimeClient) return;
    if (sharedPreviewService?.lifecycle !== "running") return;
    return getDesktopHost()?.browser?.onUserInteraction?.((event) => {
      if (event.browserId !== browserId || event.workspaceId !== workspaceId) return;
      void runtimeClient
        .keepWorkspaceScriptRunning(workspaceId, sharedPreviewService.scriptName)
        .catch(() => {});
    });
  }, [
    studio,
    ownsSupervisedService,
    sharedPreviewService?.lifecycle,
    sharedPreviewService?.scriptName,
    runtimeClient,
    browserId,
    workspaceId,
  ]);
}

/** A service that stopped on its idle timer reveals the truthful stopped state. */
function useIdleStoppedState(input: {
  studio: boolean;
  awaitingStart: boolean;
  stateObject: ReturnType<typeof asJsonObject>;
  sharedPreviewService: ReturnType<typeof resolveSharedPreviewService>;
  ownsSupervisedService: boolean;
  updateTab(update: (state: JsonValue | undefined) => JsonValue): void;
}) {
  const { studio, awaitingStart, updateTab } = input;
  const sharedPreviewService = input.sharedPreviewService;
  useEffect(() => {
    if (!studio || !input.ownsSupervisedService || awaitingStart) return;
    if (sharedPreviewService?.lifecycle !== "stopped" || !sharedPreviewService.idleStopped) return;
    updateTab((current) => ({
      ...withAutoStarted(current, "script"),
      awaitingStart: true,
      idleStopped: true,
    }));
  }, [
    studio,
    input.ownsSupervisedService,
    awaitingStart,
    sharedPreviewService?.idleStopped,
    sharedPreviewService?.lifecycle,
    updateTab,
  ]);
}

function createBrowserTabIcon(faviconUrl: string | null) {
  return function BrowserTabIcon({ size, color }: PanelIconProps) {
    const source = useMemo(() => (faviconUrl ? { uri: faviconUrl } : undefined), []);
    const imageStyle = useMemo(() => ({ width: size, height: size, borderRadius: 3 }), [size]);

    if (faviconUrl) {
      return <Image accessibilityIgnoresInvertColors source={source} style={imageStyle} />;
    }

    return <Globe size={size} color={color} />;
  };
}

function useBrowserPanelDescriptor(
  target: {
    kind: "browser";
    browserId: string;
  },
  context: PanelDescriptorContext,
): PanelDescriptor {
  const browser = useBrowserStore((state) => state.browsersById[target.browserId] ?? null);
  const previewName = usePreviewTargetName({ ...context, browserTitle: browser?.title });
  const host = useHosts().find((entry) => entry.serverId === context.serverId);
  const computerName = host ? hostDisplayName(host) : context.serverId;
  const url = browser?.url ?? (previewName ? "" : "about:blank");
  const icon = createBrowserTabIcon(browser?.faviconUrl ?? null);
  const label = previewName ?? browserTabLabel({ title: browser?.title ?? "", url });

  return {
    label,
    subtitle: previewName ? computerName : url,
    tooltip: previewName ? `${label} · ${computerName}` : url || label,
    titleState: "ready",
    icon,
    statusBucket: browser?.isLoading ? "running" : null,
  };
}

/** The Script side's own state, read once so the render paths stay flat. */
function useStudioScriptState(browserId: string, studio: boolean) {
  const { serverId, workspaceId, state } = usePaneContext();
  const updateTab = usePreviewTabStateWriter();
  const runtimeClient = useHostRuntimeClient(serverId);
  const isLocalStudioHost = useIsLocalDaemon(serverId);
  const localDaemonState = useLocalDaemonServerIdState();
  const workspace = useWorkspace(serverId, workspaceId);
  const { scriptName: defaultScriptName } = usePreviewDefaultScript(
    serverId,
    workspace?.projectId ?? null,
  );
  const defaultHydrated = usePreviewDefaultScriptHydrated();
  const { focusPane, isInteractive } = usePaneFocus();
  const cwd = useWorkspaceDirectory(serverId, workspaceId);
  const corner = useStudioCorner();
  const { expanded } = useStudioExpansion();
  const stateObject = asJsonObject(state);
  const remote = stateObject?.remoteStudio ?? null;
  const remoteTarget = useMemo(
    () => resolveRemoteStudioTarget({ remote, serverId, workspaceId }),
    [remote, serverId, workspaceId],
  );
  const serviceScriptName = resolveServiceScriptName(stateObject);
  const awaitingStart = isDeferredPreview(studio, stateObject, remoteTarget !== null);
  // Per-client services keep their private viewer and lifecycle after an explicit Start.
  const perClientInstancesSupported = useHostFeature(serverId, "previewPerClientInstances");
  const perClientService = useMemo(
    () =>
      resolvePerClientService(
        perClientInstancesSupported && defaultHydrated,
        workspace?.scripts ?? [],
        serviceScriptName,
        defaultScriptName,
      ),
    [
      defaultHydrated,
      defaultScriptName,
      perClientInstancesSupported,
      serviceScriptName,
      workspace?.scripts,
    ],
  );
  const storedServiceTarget = useMemo(
    () => resolveStoredStudioServiceTarget({ state, serverId, workspaceId }),
    [state, serverId, workspaceId],
  );
  const storedRoutePending = storedServiceTarget !== null && localDaemonState.status === "loading";
  const effectiveRemoteTarget =
    remoteTarget ?? (!isLocalStudioHost && !storedRoutePending ? storedServiceTarget : null);
  const remoteApp = useMemo(() => readRemoteAppTarget(stateObject?.remoteApp), [stateObject]);
  const sharedPreviewService = useMemo(
    () => resolveSharedPreviewService(workspace?.scripts, serviceScriptName, defaultScriptName),
    [defaultScriptName, serviceScriptName, workspace?.scripts],
  );
  usePreviewInteractionKeepAlive({
    studio,
    browserId,
    workspaceId,
    runtimeClient,
    ownsSupervisedService:
      !effectiveRemoteTarget && !perClientService && !remoteApp && Boolean(sharedPreviewService),
    sharedPreviewService,
  });
  useIdleStoppedState({
    studio,
    awaitingStart,
    stateObject,
    sharedPreviewService,
    ownsSupervisedService:
      !effectiveRemoteTarget && !perClientService && !remoteApp && Boolean(sharedPreviewService),
    updateTab,
  });
  const handlePreviewStopped = useCallback(() => {
    // Only the ordinary Studio browser is backed by these supervised workspace services.
    // Its existing deferred panel is the truthful stopped state and restart action.
    // Private per-client and remote-app viewers own independent lifecycles.
    if (!studio || effectiveRemoteTarget || perClientService || remoteApp) return;
    updateTab((current) => ({
      ...withAutoStarted(current, "script"),
      awaitingStart: true,
      idleStopped: false,
    }));
  }, [effectiveRemoteTarget, perClientService, remoteApp, updateTab, studio]);
  const handlePreviewStarted = useCallback(
    (url: string, scriptName: string) => {
      const service = workspace?.scripts.find((script) => script.scriptName === scriptName);
      if (!isLocalStudioHost || !getIsElectron() || service?.backendMode === "per-client") {
        useBrowserStore.getState().updateBrowser(browserId, { lastError: null });
        updateTab((current) => ({
          ...withAutoStarted(current, "script"),
          awaitingStart: false,
          idleStopped: false,
          serviceScriptName: scriptName,
          remoteStudio: { serverId, workspaceId, scriptName },
        }));
        return;
      }
      useBrowserStore.getState().updateBrowser(browserId, { url, lastError: null });
      updateTab((current) => ({
        ...withAutoStarted(current, "script"),
        awaitingStart: false,
        idleStopped: false,
        serviceUrl: url,
        serviceScriptName: scriptName,
      }));
    },
    [browserId, isLocalStudioHost, serverId, updateTab, workspace?.scripts, workspaceId],
  );
  return {
    storedRoutePending,
    idleStopped: stateObject?.idleStopped === true,
    awaitingStart,
    browserId,
    corner,
    cwd,
    effectiveRemoteTarget,
    expanded,
    focusPane,
    handlePreviewStarted,
    handlePreviewStopped,
    isInteractive,
    remote,
    remoteApp,
    serverId,
    serviceScriptName,
    studio,
    stateObject,
    workspaceId,
  };
}

type StudioScriptState = ReturnType<typeof useStudioScriptState>;

/**
 * The Script side of a preview: the workspace's web app, its start action, its
 * remote and remote-desktop variants and the in-preview toolbar. It owns one
 * browser guest and nothing about how the app is launched, so the unified
 * preview can keep it mounted while the Native side is showing.
 */
function StudioScriptPreviewSurface({
  browserId,
  studio,
  onShowNative,
}: UnifiedScriptSurfaceProps & { studio: boolean }) {
  const model = useStudioScriptState(browserId, studio);
  const starting = useStudioPreviewStarting(browserId);
  const showSplash = usePreviewSplashVisible();
  const { onScriptTerminalAvailable } = usePaneContext();
  const loadError = useBrowserStore((state) => state.browsersById[browserId]?.lastError ?? null);
  const unreachable =
    studio &&
    isUnreachableLocalPreviewError(loadError) &&
    !model.effectiveRemoteTarget &&
    !model.remoteApp;
  if (starting)
    return showSplash ? (
      <PreviewSplash />
    ) : (
      <RemoteStudioStatus
        loading
        code=""
        message=""
        loadingMessage="Waiting for app services to respond."
        testID="preview-starting"
      />
    );
  if (model.storedRoutePending)
    return <RemoteStudioStatus loading code="PREVIEW_DISCONNECTED" message="" />;
  if (model.remote && !model.effectiveRemoteTarget)
    return <Text>PREVIEW_ACCESS_DENIED · Reopen this service from its workspace.</Text>;
  if ((model.awaitingStart || unreachable) && !model.effectiveRemoteTarget && !model.remoteApp)
    return (
      <PreviewStartPanel
        loadError={unreachable ? (loadError ?? undefined) : undefined}
        serverId={model.serverId}
        workspaceId={model.workspaceId}
        onStarted={model.handlePreviewStarted}
        onServiceTerminalAvailable={onScriptTerminalAvailable}
        idleStopped={model.idleStopped}
        onShowNative={onShowNative}
        initialScriptName={model.serviceScriptName ?? undefined}
      />
    );
  if (model.effectiveRemoteTarget)
    return (
      <RemoteStudioSession
        browserId={model.browserId}
        target={model.effectiveRemoteTarget}
        bridge={getStudioPreviewBridge()}
        initialViewport={parsePreviewViewport(model.stateObject?.previewViewport)}
        active={model.isInteractive}
      >
        <StudioBrowserGuest model={model} />
      </RemoteStudioSession>
    );
  if (model.remoteApp)
    return (
      <RemoteAppViewer
        serverId={model.serverId}
        sourceId={model.remoteApp.sourceId}
        title={model.remoteApp.title}
        grant={model.remoteApp.grant}
      />
    );
  if (model.remote)
    return <Text>PREVIEW_ACCESS_DENIED ? Reopen this service from its workspace.</Text>;
  return <StudioBrowserGuest model={model} />;
}

export function StudioScriptPreview(props: UnifiedScriptSurfaceProps & { studio: boolean }) {
  return <StudioScriptPreviewSurface {...props} />;
}

/** An App Preview saves its size for the workspace, and separately for each named view. */
function usePreviewSizeScope(model: StudioScriptState): PreviewSizeScope | undefined {
  const { studio, serverId, workspaceId, stateObject } = model;
  const viewId =
    typeof stateObject?.previewTargetId === "string" ? stateObject.previewTargetId : null;
  const viewViewport = viewId ? parsePreviewViewport(stateObject?.previewViewport) : undefined;
  return studio
    ? {
        key: previewSizeKey(serverId, workspaceId, viewId),
        ...(viewViewport ? { viewViewport } : {}),
      }
    : undefined;
}

function StudioBrowserGuest({ model }: { model: StudioScriptState }) {
  const previewSize = usePreviewSizeScope(model);
  const toolbarActions = useMemo(
    () =>
      !model.corner && model.studio ? (
        <StudioToolbar
          compact
          onStopped={model.handlePreviewStopped}
          serviceScriptName={model.serviceScriptName}
        />
      ) : null,
    [model.corner, model.handlePreviewStopped, model.serviceScriptName, model.studio],
  );
  return (
    <BrowserPane
      previewSize={previewSize}
      toolbarActions={toolbarActions}
      expanded={model.studio && model.expanded}
      compact={model.corner}
      fitToPane={model.studio}
      browserId={model.browserId}
      serverId={model.serverId}
      workspaceId={model.workspaceId}
      cwd={model.cwd}
      isInteractive={model.isInteractive}
      onFocusPane={model.focusPane}
    />
  );
}

/**
 * The Script side as the unified preview injects it: a preview screen that opened
 * as a native one has no service URL yet, so it gets the same truthful stopped
 * state a deferred Studio preview shows.
 */
export function UnifiedScriptPreviewSurface(props: UnifiedScriptSurfaceProps) {
  return <StudioScriptPreview {...props} studio />;
}

/** One tab composes independent Script and Native owners in the detected or chosen layout. */
function UnifiedStudioPreview({ browserId }: { browserId: string }) {
  const { serverId, workspaceId, state } = usePaneContext();
  const updateTab = usePreviewTabStateWriter();
  const workspace = useWorkspace(serverId, workspaceId);
  const detected = useDetectedPreviewLayout({ serverId, workspaceId });
  const nativeTabsSupported = useHostFeature(serverId, "nativePreviewTabs");
  const compact = useIsCompactFormFactor();
  const stored = readUnifiedPreviewState(state);
  const layout = stored.layout ?? detected.layout ?? "script";
  const projectId = workspace?.projectId;
  const selectLayout = useCallback(
    (next: PreviewLayout) => {
      updateTab((current) => withUnifiedPreviewLayout(current, next));
    },
    [updateTab],
  );
  const onSideShown = useCallback(
    (side: PreviewSide) => {
      if (side !== "native" || !projectId) return;
      updateTab((current) => {
        const saved = readUnifiedPreviewState(current);
        if (saved.nativeSelected && (!nativeTabsSupported || saved.nativePreviewId))
          return current ?? {};
        let next = withNativeSelected(current, true);
        if (nativeTabsSupported && !saved.nativePreviewId)
          next = withUnifiedPreviewNativeId(next, generateMessageId());
        return next;
      });
    },
    [nativeTabsSupported, projectId, updateTab],
  );
  const showNative = useCallback(() => selectLayout("native"), [selectLayout]);
  const renderNative = useCallback(() => {
    if (!projectId || !stored.nativeSelected || (nativeTabsSupported && !stored.nativePreviewId))
      return null;
    return (
      <NativePreviewScreen
        key={JSON.stringify([serverId, workspaceId, projectId, stored.nativePreviewId ?? "legacy"])}
        serverId={serverId}
        workspaceId={workspaceId}
        projectId={projectId}
        {...(stored.nativePreviewId ? { previewId: stored.nativePreviewId } : {})}
      />
    );
  }, [
    nativeTabsSupported,
    projectId,
    serverId,
    stored.nativePreviewId,
    stored.nativeSelected,
    workspaceId,
  ]);
  const renderScript = useCallback(
    () => (
      <StudioScriptPreview
        key={JSON.stringify([serverId, workspaceId, projectId])}
        browserId={browserId}
        studio
        onShowNative={detected.hasNative ? showNative : undefined}
      />
    ),
    [browserId, detected.hasNative, projectId, serverId, showNative, workspaceId],
  );
  return (
    <UnifiedPreviewFrame
      compact={compact}
      layout={layout}
      onLayoutChange={selectLayout}
      onSideShown={onSideShown}
      renderNative={renderNative}
      renderScript={renderScript}
    />
  );
}

function BrowserPanel() {
  const { target, state } = usePaneContext();
  invariant(target.kind === "browser", "BrowserPanel requires browser target");
  // A plain browser tab is the Script surface alone. An app preview gets the
  // unified frame, which owns the layout and the Native side.
  const surface = !isStudioTab({ target, state }) ? (
    <StudioScriptPreview browserId={target.browserId} studio={false} />
  ) : (
    <UnifiedStudioPreview browserId={target.browserId} />
  );
  return (
    <View style={styles.panel}>
      <AgentTabControlBar browserId={target.browserId} />
      <View style={styles.panelBody}>{surface}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, minHeight: 0 },
  panelBody: { flex: 1, minHeight: 0 },
});

export const browserPanelRegistration = definePanel("browser", {
  component: BrowserPanel,
  useDescriptor: useBrowserPanelDescriptor,
});
