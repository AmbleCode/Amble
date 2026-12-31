import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { RetainedPanel } from "@/components/retained-panel";
import { StyleSheet } from "react-native-unistyles";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppLibrary, type SharedPageSlot } from "./app-library";
import { APP_LIBRARY_CONTENT_MAX_WIDTH } from "./app-library-layout";
import { useViewerAppIcons } from "./app-icons";
import { recordAppLibraryOpen } from "./app-library-pins";
import { createClientPreviewModel } from "./model";
import type { ClientPreviewBridge } from "./contracts";
import { OpeningOverlay } from "./opening-overlay";
import { SharedSimulator } from "./shared-simulator";
import { classifyViewerRecovery } from "./viewer-recovery-model";
import { ViewerRecoveryNotice } from "./viewer-recovery";

import { ViewerErrorHistorySection } from "@/features/diagnostics/error-history";
import { useForgetSavedApp } from "./forget-saved-app";
import { viewerRatingOutcome } from "./viewer-rating-outcome";
import { usePreviewRating } from "@/features/navigation/product-help/rating-prompt/index";

/** An `open` request naming a connection this device no longer saves opens nothing. */
export const UNKNOWN_OPEN_REQUEST_MESSAGE = "That app is no longer saved on this device.";

function isHomeEligible(input: {
  initializing: boolean;
  homeOpening: boolean;
  state: ReturnType<ReturnType<typeof createClientPreviewModel>["getState"]>;
  opening: unknown;
  simulator: unknown;
}): boolean {
  return !(
    input.initializing ||
    input.homeOpening ||
    input.state.busy ||
    input.state.viewer ||
    input.state.activeConnectionId ||
    input.opening ||
    input.simulator
  );
}

function canShowRecovery(
  recovery: ReturnType<typeof classifyViewerRecovery>,
  viewerState: ReturnType<ReturnType<typeof createClientPreviewModel>["getState"]>["viewerState"],
) {
  return recovery && viewerState && !["loading", "ready"].includes(viewerState.state);
}

/** Native app-only landing screen; it never requests workspace or host-management access. */
export function ViewerHome({
  bridge,
  onManage,
  initialConnectionId,
  onBackToProjects,
  onScanInvitation,
  onHomeEligibilityChange,
  shared,
  keepListOpen,
}: {
  bridge: ClientPreviewBridge;
  onManage(): void;
  /**
   * The `/viewer?open=` request. It is a local lookup key into the saved list, never
   * authority: the host still authorizes the open. Unknown ids open nothing.
   */
  initialConnectionId?: string;
  /** Present only when this device also has owner/developer hosts. */
  onBackToProjects?: () => void;
  /**
   * Scans an invitation instead of pasting one. Wired from the host screen, which owns the
   * scanner and the route; this screen only decides which empty-state action is primary.
   */
  onScanInvitation?: () => void;
  /** Presentation only: idle library eligibility, never viewer or host authority. */
  onHomeEligibilityChange?: (eligible: boolean) => void;
  shared?: SharedPageSlot;
  /** True when the screen holds more than apps, so a sole app must not open over it. */
  keepListOpen?: () => Promise<boolean>;
}) {
  const insets = useSafeAreaInsets();
  const contentStyle = [
    styles.content,
    {
      paddingTop: styles.content.paddingTop + insets.top,
      paddingBottom: styles.content.padding + insets.bottom,
      paddingLeft: styles.content.padding + insets.left,
      paddingRight: styles.content.padding + insets.right,
    },
  ];
  const [model] = useState(() =>
    createClientPreviewModel(
      bridge,
      {
        create: () => "",
        ready: () => {},
        remove: () => {},
      },
      { viewerOnly: true, expanded: true },
    ),
  );
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  usePreviewRating(viewerRatingOutcome(state));
  const [retainedConnections, setRetainedConnections] = useState<typeof state.connections | null>(
    null,
  );
  const retainedConnectionsRef = useRef(retainedConnections);
  retainedConnectionsRef.current = retainedConnections;
  const connections = retainedConnections ?? state.connections;
  const iconConnections = useViewerAppIcons(bridge, connections);
  const [simulator, setSimulator] = useState<{ connectionId: string; label: string } | null>(null);
  const [opening, setOpening] = useState<{ connectionId: string; label: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [unknownRequest, setUnknownRequest] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [homeOpening, setHomeOpening] = useState(false);
  const homeReporter = useRef(onHomeEligibilityChange);
  homeReporter.current = onHomeEligibilityChange;
  const revokeHome = useCallback(() => homeReporter.current?.(false), []);
  const homeEligible = isHomeEligible({ initializing, homeOpening, state, opening, simulator });
  useLayoutEffect(() => {
    onHomeEligibilityChange?.(homeEligible);
    return () => onHomeEligibilityChange?.(false);
  }, [onHomeEligibilityChange, homeEligible]);
  const selection = useRef(0);
  const invalidateSelection = useCallback(() => {
    selection.current++;
  }, []);
  const closeSimulator = useCallback(() => {
    invalidateSelection();
    setSimulator(null);
  }, [invalidateSelection]);
  const open = useCallback(
    async (connectionId: string) => {
      const revision = ++selection.current;
      revokeHome();
      setHomeOpening(true);
      try {
        const connection = (retainedConnectionsRef.current ?? model.getState().connections).find(
          (entry) => entry.connectionId === connectionId,
        );
        const label = connection?.label ?? "";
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
          setOpening({ connectionId, label });
          await model.open(connectionId);
          // A cancelled open can still resolve late. Its revision was invalidated, so the result
          // is dropped rather than recorded as a recent or read as the current app.
          if (selection.current !== revision) return;
          setOpening(null);
          // A refused or failed attempt never belongs in the jump-back-in row.
          if (!model.getState().error) recordAppLibraryOpen(connectionId);
          return;
        }
        recordAppLibraryOpen(connectionId);
      } finally {
        if (selection.current === revision) setHomeOpening(false);
      }
    },
    [model, revokeHome],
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
    setHomeOpening(false);
    setOpening(null);
    void model.stopViewer();
  }, [invalidateSelection, model]);
  useEffect(() => {
    let active = true;
    setInitializing(true);
    revokeHome();
    void model
      .refresh()
      .then(async () => {
        if (!active) return;
        const loaded = model.getState();
        if (loaded.error) return;
        // An explicit `open` request replaces the sole-app auto-open for this visit; the
        // request names the app, so the device does not get to substitute another one.
        if (initialConnectionId) {
          const requested = loaded.connections.find(
            (entry) => entry.connectionId === initialConnectionId,
          );
          if (!requested) {
            setUnknownRequest(initialConnectionId);
            return;
          }
          void open(requested.connectionId);
          return;
        }
        if (loaded.connections.length !== 1 || (await keepListOpen?.()) || !active) return;
        void open(loaded.connections[0]!.connectionId);
        return undefined;
      })
      .finally(() => {
        if (active) setInitializing(false);
      });
    return () => {
      active = false;
      invalidateSelection();
      model.close();
    };
  }, [model, open, invalidateSelection, initialConnectionId, revokeHome, keepListOpen]);
  const refresh = useCallback(() => {
    void model.refresh().then(() => {
      if (!model.getState().error) setRetainedConnections(null);
      return undefined;
    });
  }, [model]);
  // Pull-to-refresh reuses that same refresh. It owns its own busy flag so the list's `busy`
  // stays the model's, and the indicator is never left showing a gesture that already ended.
  const pullToRefresh = useCallback(() => {
    setRefreshing(true);
    void model
      .refresh()
      .then(() => {
        if (!model.getState().error) setRetainedConnections(null);
        return undefined;
      })
      .finally(() => setRefreshing(false));
  }, [model]);
  const closeViewer = useCallback(() => void model.stopViewer(), [model]);
  const afterForget = useCallback(
    async (connectionId: string) => {
      // Persistence already succeeded. Keep the known siblings while the owner reloads.
      setRetainedConnections(
        (retainedConnections ?? model.getState().connections).filter(
          (entry) => entry.connectionId !== connectionId,
        ),
      );
      if (model.getState().activeConnectionId === connectionId) {
        invalidateSelection();
        setOpening(null);
        setHomeOpening(false);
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
  // Held outside the element so the scroll view is not handed a new element type each render.
  const refreshControl = useMemo(
    () => (
      <RefreshControl
        refreshing={refreshing}
        onRefresh={pullToRefresh}
        testID="viewer-home-refresh"
      />
    ),
    [pullToRefresh, refreshing],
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
  const reconnect = useCallback(() => {
    const connectionId = state.activeConnectionId;
    if (connectionId) void open(connectionId);
  }, [open, state.activeConnectionId]);
  let unavailableMessage: string | undefined;
  if (unknownRequest) unavailableMessage = UNKNOWN_OPEN_REQUEST_MESSAGE;
  return (
    <View style={styles.root}>
      <RetainedPanel active={!simulator}>
        <ScrollView
          style={styles.root}
          contentContainerStyle={contentStyle}
          testID="viewer-home"
          refreshControl={refreshControl}
        >
          <AppLibrary
            connections={iconConnections}
            busy={state.busy}
            connectionsLoading={!state.connectionsLoaded}
            connectionsFailed={state.connectionsFailed}
            error={state.error}
            onOpen={open}
            onRefresh={refresh}
            onManage={onManage}
            onForget={forgotten.forget}
            shared={shared}
            forgettingId={forgotten.pendingId}
            forgetError={forgotten.error}
            {...(onBackToProjects ? { onBackToProjects } : {})}
            {...(onScanInvitation ? { onScanInvitation } : {})}
            unavailableMessage={unavailableMessage}
          />
          {recovery && canShowRecovery(recovery, state.viewerState) ? (
            <ViewerRecoveryNotice
              state={recovery}
              errorText={state.error}
              busy={state.busy}
              onReconnect={
                recovery.canReconnect && state.activeConnectionId ? reconnect : undefined
              }
              onBackToApps={closeViewer}
              onUseInvitation={onManage}
            />
          ) : null}
          <ViewerErrorHistorySection
            connections={connections}
            maxWidth={APP_LIBRARY_CONTENT_MAX_WIDTH}
          />
          {opening ? (
            <OpeningOverlay
              connectionId={opening.connectionId}
              label={opening.label}
              onCancel={cancelOpening}
            />
          ) : null}
        </ScrollView>
      </RetainedPanel>
      {simulator ? (
        <SharedSimulator
          bridge={bridge}
          connectionId={simulator.connectionId}
          title={simulator.label}
          onClose={closeSimulator}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface1,
  },
  content: {
    flexGrow: 1,
    padding: theme.spacing[4],
    paddingTop: theme.spacing[6],
    gap: theme.spacing[3],
  },
}));
