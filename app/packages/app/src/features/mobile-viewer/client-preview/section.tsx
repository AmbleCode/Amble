import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ClientPreviewBridge } from "./contracts";
import { getClientPreviewBridge } from "./platform";
import { ViewerIdleNotice } from "./viewer-idle-notice";
import { AppViewerMenu } from "./app-viewer-menu";
import { AppLibrary, type SharedPageSlot } from "./app-library";
import { APP_LIBRARY_CONTENT_MAX_WIDTH } from "./app-library-layout";
import { useViewerAppIcons } from "./app-icons";
import type { BrowserAppNavigation } from "@/desktop/browser/pane";
import { recordAppLibraryOpen } from "./app-library-pins";
import { RetainedPanel } from "@/components/retained-panel";
import { BrowserPane } from "@/desktop/browser/pane";
import { useBrowserStore } from "@/desktop/browser/store";
import { getDesktopHost } from "@/desktop/host";
import { ViewerErrorHistorySection } from "@/features/diagnostics/error-history";
import { PreviewAuthenticationSurface } from "@/features/mobile-viewer/preview-authentication";
import { createClientPreviewModel, type ClientPreviewSnapshot } from "./model";
import { OpeningOverlay } from "./opening-overlay";
import { SharedSimulator } from "./shared-simulator";
import { classifyViewerRecovery } from "./viewer-recovery-model";
import { ViewerRecoveryNotice } from "./viewer-recovery";
import { IdlePreview } from "@/features/preview-lifecycle/preview-idle";
import { useForgetSavedApp } from "./forget-saved-app";

type PreviewModel = ReturnType<typeof createClientPreviewModel>;

interface ReceivedAppsProps {
  initialConnectionId?: string;
  onManage?: () => void;
  onBackToProjects?: () => void;
  onAddComputer?: () => void;
  shared?: SharedPageSlot;
}

export function ReceivedAppsScreen(props: ReceivedAppsProps) {
  const bridge = getClientPreviewBridge();
  return bridge ? (
    <ConnectedClientPreview bridge={bridge} {...props} />
  ) : (
    <Text style={styles.text}>
      PREVIEW_CLIENT_UNAVAILABLE · Private app viewing is unavailable in this client. Use the Amble
      desktop or mobile app.
    </Text>
  );
}

function ConnectedClientPreview({
  bridge,
  initialConnectionId,
  onManage,
  onBackToProjects,
  onAddComputer,
  shared,
}: ReceivedAppsProps & {
  bridge: ClientPreviewBridge;
}) {
  const [model] = useState(() =>
    createClientPreviewModel(
      bridge,
      {
        create: () => useBrowserStore.getState().createBrowser({ initialUrl: "about:blank" }),
        ready: (viewer) =>
          useBrowserStore.getState().updateBrowser(viewer.browserId, {
            url: viewer.url,
            profilePartition: viewer.partition,
          }),
        remove: (browserId) => useBrowserStore.getState().removeBrowser(browserId),
      },
      { viewerOnly: true },
    ),
  );
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const [retainedConnections, setRetainedConnections] = useState<typeof state.connections | null>(
    null,
  );
  const retainedConnectionsRef = useRef(retainedConnections);
  retainedConnectionsRef.current = retainedConnections;
  const connections = retainedConnections ?? state.connections;
  const iconConnections = useViewerAppIcons(bridge, connections);
  const viewerState = useMemo(
    () => ({ ...state, connections: iconConnections }),
    [state, iconConnections],
  );
  const [simulator, setSimulator] = useState<{ connectionId: string; label: string } | null>(null);
  const [unknownRequest, setUnknownRequest] = useState<string | null>(null);
  const [opening, setOpening] = useState<{ connectionId: string; label: string } | null>(null);
  const selection = useRef(0);
  const invalidateSelection = useCallback(() => {
    selection.current++;
  }, []);
  const afterForget = useCallback(
    async (connectionId: string) => {
      setRetainedConnections(
        (retainedConnections ?? model.getState().connections).filter(
          (entry) => entry.connectionId !== connectionId,
        ),
      );
      if (model.getState().activeConnectionId === connectionId) {
        invalidateSelection();
        setOpening(null);
        await model.stopViewer();
      }
      setSimulator((current) => (current?.connectionId === connectionId ? null : current));
      await model.refresh();
      if (model.getState().error) throw new Error("PREVIEW_CLIENT_FAILED");
      setRetainedConnections(null);
    },
    [invalidateSelection, model, retainedConnections],
  );
  const forgotten = useForgetSavedApp({
    bridge,
    connections,
    onForgot: afterForget,
  });
  const closeSimulator = useCallback(() => {
    invalidateSelection();
    setSimulator(null);
  }, [invalidateSelection]);
  const open = useCallback(
    async (connectionId: string) => {
      const revision = ++selection.current;
      const connection = (retainedConnectionsRef.current ?? model.getState().connections).find(
        (entry) => entry.connectionId === connectionId,
      );
      if (connection?.nativePreview) {
        try {
          await model.stopViewer();
        } catch {
          if (selection.current === revision) setSimulator(null);
          return;
        }
        if (model.getState().error) {
          if (selection.current === revision) setSimulator(null);
          return;
        }
        if (selection.current === revision) setSimulator(connection);
      } else {
        setSimulator(null);
        // The cover goes up before the open is awaited, so the tap is acknowledged immediately.
        setOpening({ connectionId, label: connection?.label ?? "" });
        await model.open(connectionId);
        // A cancelled open can still resolve late. Its revision was invalidated, so the result
        // is dropped rather than recorded as a recent.
        if (selection.current !== revision) return;
        setOpening(null);
        // A refused or failed attempt never belongs in the jump-back-in row.
        if (!model.getState().error) recordAppLibraryOpen(connectionId);
        return;
      }
      recordAppLibraryOpen(connectionId);
    },
    [model],
  );
  // The cover leaves on its own once the viewer is up, so a successful open needs no timer.
  useEffect(() => {
    if (!opening) return;
    if (state.error) setOpening(null);
    else if (state.viewerState?.state === "ready") setOpening(null);
  }, [opening, state.error, state.viewerState?.state]);
  const cancelOpening = useCallback(() => {
    // Invalidating the revision is what stops a late open from landing: the in-flight promise
    // resolves into a revision nobody owns any more, and the viewer it started is stopped.
    invalidateSelection();
    setOpening(null);
    void model.stopViewer();
  }, [invalidateSelection, model]);
  useEffect(() => {
    let active = true;
    void model.refresh().then(() => {
      if (!active) return;
      const loaded = model.getState();
      if (loaded.error || !initialConnectionId) return;
      // The `open` param is a local lookup key, not authority, so an id this device no longer
      // saves shows the library with a notice and opens nothing.
      const requested = loaded.connections.find(
        (entry) => entry.connectionId === initialConnectionId,
      );
      if (requested) void open(requested.connectionId);
      else setUnknownRequest(initialConnectionId);
      return undefined;
    });
    return () => {
      active = false;
      invalidateSelection();
      model.close();
    };
  }, [model, open, invalidateSelection, initialConnectionId]);
  const refresh = useCallback(() => {
    void model.refresh().then(() => {
      if (!model.getState().error) setRetainedConnections(null);
      return undefined;
    });
  }, [model]);
  useEffect(() => bridge.onSafetyChanged?.(refresh), [bridge, refresh]);
  const appActive = Boolean(state.viewer || simulator || opening);
  const unavailableMessage = unknownRequest
    ? "That app is no longer saved on this device."
    : undefined;
  return (
    <View style={styles.root} testID="private-client-section">
      <RetainedPanel active={!appActive} style={styles.root}>
        <ScrollView contentContainerStyle={styles.library}>
          <AppLibrary
            connections={iconConnections}
            busy={state.busy}
            connectionsLoading={!state.connectionsLoaded}
            connectionsFailed={state.connectionsFailed}
            error={state.error}
            onOpen={open}
            onRefresh={refresh}
            onManage={onManage}
            onBackToProjects={onBackToProjects}
            onAddComputer={onAddComputer}
            shared={shared}
            onForget={forgotten.forget}
            forgettingId={forgotten.pendingId}
            forgetError={forgotten.error}
            unavailableMessage={unavailableMessage}
          />
          <ViewerErrorHistorySection
            connections={connections}
            maxWidth={APP_LIBRARY_CONTENT_MAX_WIDTH}
          />
        </ScrollView>
      </RetainedPanel>
      {opening ? (
        <OpeningOverlay
          connectionId={opening.connectionId}
          label={opening.label}
          onCancel={cancelOpening}
        />
      ) : null}
      <RetainedPanel active={appActive} style={styles.root}>
        {simulator ? (
          <SharedSimulator
            bridge={bridge}
            connectionId={simulator.connectionId}
            title={simulator.label}
            onClose={closeSimulator}
          />
        ) : null}
        <SharedViewer model={model} state={viewerState} bridge={bridge} />
      </RetainedPanel>
    </View>
  );
}

function SharedViewer({
  model,
  state,
  bridge,
}: {
  model: PreviewModel;
  state: ClientPreviewSnapshot;
  bridge: ClientPreviewBridge;
}) {
  const closeViewer = useCallback(() => {
    void model.stopViewer();
  }, [model]);
  const viewerId = state.viewer?.viewerId;
  const authentication = useMemo(
    () => (viewerId ? bridge.authentication?.(viewerId) : undefined),
    [bridge, viewerId],
  );
  const subscribeActivity = useCallback(
    (listener: () => void) => {
      const unsubscribe = bridge.onViewerInteraction?.((id) => {
        if (id === viewerId) listener();
      });
      const unsubscribeBrowser = getDesktopHost()?.browser?.onUserInteraction?.((event) => {
        if (event.browserId === state.viewer?.browserId) listener();
      });
      return () => {
        unsubscribe?.();
        unsubscribeBrowser?.();
      };
    },
    [bridge, viewerId, state.viewer?.browserId],
  );
  const recovery = useMemo(
    () =>
      classifyViewerRecovery({
        error: state.error,
        viewerStateCode: state.viewerState?.code,
        viewerState: state.viewerState?.state,
      }),
    [state.error, state.viewerState?.code, state.viewerState?.state],
  );
  const activeConnectionId = state.activeConnectionId;
  const viewerStatus = state.viewerState?.state;
  const reconnect = useCallback(() => {
    if (activeConnectionId) void model.open(activeConnectionId);
  }, [model, activeConnectionId]);
  const label =
    state.connections.find((entry) => entry.connectionId === activeConnectionId)?.label ??
    "Shared app";
  const icon = state.connections.find((entry) => entry.connectionId === activeConnectionId)?.icon;
  const renderAppControls = useCallback(
    (navigation: BrowserAppNavigation) => (
      <AppViewerMenu
        connectionId={activeConnectionId ?? undefined}
        icon={icon}
        title={label}
        navigation={navigation}
        onBack={closeViewer}
      />
    ),
    [label, icon, closeViewer, activeConnectionId],
  );
  if (!state.viewer) return null;
  const content =
    Platform.OS === "web" ? (
      <BrowserPane
        browserId={state.viewer.browserId}
        serverId=""
        workspaceId=""
        cwd={null}
        fitToPane
        isInteractive
        renderAppControls={renderAppControls}
        previewBridge={bridge}
      />
    ) : (
      <Text style={styles.text}>The shared app opens in its private viewer.</Text>
    );
  return (
    <IdlePreview
      identity={state.viewer.viewerId}
      inactivityRoute={state.viewerState?.inactivityRoute}
      idleSettings={state.viewerState?.idleSettings}
      onIdle={closeViewer}
      subscribeActivity={subscribeActivity}
    >
      <View testID="private-client-viewer" style={styles.viewer}>
        <ViewerIdleNotice model={model} state={state} bridge={bridge} />
        <PreviewAuthenticationSurface port={authentication} title={label} />
        {recovery && viewerStatus && !["loading", "ready"].includes(viewerStatus) ? (
          <ViewerRecoveryNotice
            state={recovery}
            errorText={state.error}
            busy={state.busy}
            onReconnect={recovery.canReconnect && activeConnectionId ? reconnect : undefined}
            onBackToApps={closeViewer}
          />
        ) : null}
        {viewerStatus === "ready" || viewerStatus === "loading" ? content : null}
      </View>
    </IdlePreview>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0 },
  library: { padding: theme.spacing[4], gap: theme.spacing[4], flexGrow: 1 },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  viewer: { flex: 1, minHeight: 0 },
}));
