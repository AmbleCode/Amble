import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { useHosts } from "@/runtime/host-runtime";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { RemoteDesktopSection } from "@/features/remote-desktop/remote-app";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { RemoteAppsSection, RemoteAppViewer } from "@/features/remote-desktop/remote-app";
import { DesktopViewer } from "./viewer";
import { DesktopSourceChooser, type DesktopSource } from "./source-chooser";
import { DesktopSettings } from "./settings";
import { styles } from "./styles";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import {
  navigateToWorkspace,
  useLastWorkspaceSelection,
} from "@/stores/navigation-active-workspace-store";
import { useAutoOpenDesktopTarget, type AutoOpenTarget } from "./use-auto-open";
import { useNativeDesktopSessions } from "./native-session-store";
import { DesktopChooserToolbar } from "./chooser-toolbar";
import { desktopComputerName } from "./computer-name";
import { useVirtualDisplay } from "./use-virtual-display";
import { DesktopSessionPrompts } from "./session-experience/session-prompts";
import { resumeIntents } from "./session-experience/use-resume-intent";
import { HostIdlePreview } from "@/features/preview-lifecycle/preview-idle";
import { captureDesktopAgentReturnState, canReturnToDesktopAgent } from "./agent-return-state";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";

export function RemoteDesktopScreen({
  serverId,
  embedded = false,
  autoOpen,
  watchAgentId,
  linkedScreenId,
}: {
  serverId: string;
  embedded?: boolean;
  autoOpen?: AutoOpenTarget;
  panelInstanceId?: string;
  watchAgentId?: string;
  /** A deep link named this screen: offered with one tap, never opened by itself. */
  linkedScreenId?: string;
}) {
  const [embeddedRunning, setEmbeddedRunning] = useState(false);
  const [setup, setSetup] = useState(false);
  const [revision, setRevision] = useState(0);
  const [availability, setAvailability] = useState<StreamDesktopAvailability | null>(null);
  useEffect(() => setAvailability(null), [serverId]);
  const [source, setSource] = useState<DesktopSource | null>(null);
  const [appSource, setAppSource] = useState<StreamSource | null>(null);
  const [autoError, setAutoError] = useState("");
  const nativeSession = useNativeDesktopSessions((state) => state.byHost[serverId]);
  const startNativeSession = useNativeDesktopSessions((state) => state.start);
  const showNativeSession = useNativeDesktopSessions((state) => state.show);
  const stopNativeSession = useNativeDesktopSessions((state) => state.stop);
  const running = embedded ? embeddedRunning : Boolean(nativeSession?.visible);
  const [paneHeight, setPaneHeight] = useState(640);
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const router = useRouter();
  const lastWorkspace = useLastWorkspaceSelection();
  const [returnTarget] = useState(() => captureDesktopAgentReturnState(serverId, lastWorkspace));
  const insets = useSafeAreaInsets();
  const topInset = useMemo(() => ({ paddingTop: insets.top }), [insets.top]);
  const bottomInset = useMemo(() => ({ paddingBottom: insets.bottom }), [insets.bottom]);
  const host = useHosts().find((entry) => entry.serverId === serverId);
  const advertisedName = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.hostname ?? null,
  );
  const title = desktopComputerName(host, advertisedName);
  useEffect(() => {
    if (!embedded && useNativeDesktopSessions.getState().byHost[serverId])
      showNativeSession(serverId);
  }, [embedded, serverId, showNativeSession]);
  const goBack = useCallback(
    () => (router.canGoBack() ? router.back() : router.replace("/open-project")),
    [router],
  );
  const backToWorkspace = useCallback(() => {
    if (returnTarget && canReturnToDesktopAgent(serverId, returnTarget)) {
      useWorkspaceLayoutStore
        .getState()
        .focusTab(`${serverId}:${returnTarget.workspaceId}`, returnTarget.tabId);
      navigateToWorkspace({
        serverId,
        workspaceId: returnTarget.workspaceId,
        preserveFocusedTab: true,
      });
      return;
    }
    goBack();
  }, [goBack, returnTarget, serverId]);
  const toggleSetup = useCallback(() => setSetup((value) => !value), []);
  const stop = useCallback(() => {
    setEmbeddedRunning(false);
    if (!embedded) stopNativeSession(serverId);
    setAppSource(null);
  }, [embedded, serverId, stopNativeSession]);
  const start = useCallback(
    (next: DesktopSource) => {
      resumeIntents.remember(serverId, next.id);
      setSource(next);
      if (embedded) setEmbeddedRunning(true);
      else startNativeSession(serverId, title, next, returnTarget, watchAgentId);
    },
    [embedded, serverId, startNativeSession, title, returnTarget, watchAgentId],
  );
  const watch = useMemo(
    () =>
      watchAgentId
        ? {
            agentId: watchAgentId,
            onBack: () => {
              stop();
              backToWorkspace();
            },
          }
        : undefined,
    [backToWorkspace, stop, watchAgentId],
  );
  const startApp = useCallback(
    (next: StreamSource) => {
      if (!embedded) stopNativeSession(serverId);
      setAppSource(next);
      setEmbeddedRunning(false);
    },
    [embedded, serverId, stopNativeSession],
  );
  const onAvailabilityChange = useCallback((next: StreamDesktopAvailability | null) => {
    setAvailability(next);
  }, []);
  useAutoOpenDesktopTarget({
    serverId,
    target: autoOpen,
    availability,
    client,
    connected,
    onDesktop: start,
    onApp: startApp,
    onError: setAutoError,
  });
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const virtualDisplay = useVirtualDisplay({
    serverId,
    client,
    connected,
    availability,
    onAvailabilityChange,
    onOpen: start,
    onRefresh: refresh,
  });
  const measurePane = useCallback((event: { nativeEvent: { layout: { height: number } } }) => {
    const height = event.nativeEvent.layout.height;
    setPaneHeight((current) => (Math.abs(current - height) > 2 ? height : current));
  }, []);
  const editApps = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, "remote-desktop")),
    [router, serverId],
  );
  const apps = useMemo(
    () => (
      <RemoteAppsSection
        serverId={serverId}
        onOpen={startApp}
        searchable
        quickAccess
        listMaxHeight={Math.min(320, Math.max(120, paneHeight * 0.4))}
        onAddApps={editApps}
      />
    ),
    [serverId, startApp, paneHeight, editApps],
  );
  const desktopStatus = useMemo(
    () => (
      <RemoteDesktopSection
        key={revision}
        serverId={serverId}
        hideStart
        onAvailabilityChange={onAvailabilityChange}
      />
    ),
    [revision, serverId, onAvailabilityChange],
  );
  return (
    <HostIdlePreview
      serverId={serverId}
      identity={JSON.stringify([serverId, appSource])}
      enabled={!embedded && Boolean(appSource)}
      onIdle={stop}
    >
      <View style={styles.screen} onLayout={measurePane}>
        <View style={running || appSource ? styles.hidden : undefined}>
          <DesktopChooserToolbar
            embedded={embedded}
            setup={setup}
            onBack={goBack}
            onToggleSetup={toggleSetup}
            onRefresh={refresh}
            inset={embedded ? undefined : topInset}
          />
        </View>
        {running && embedded && (
          <DesktopViewer
            serverId={serverId}
            title={title}
            source={source}
            embedded={embedded}
            hostPlatform={host?.platform}
            onBack={backToWorkspace}
            backLabel={canReturnToDesktopAgent(serverId, returnTarget) ? "Return to Agent" : "Back"}
            switchScopeKey={JSON.stringify([serverId, returnTarget])}
            onStop={stop}
            watch={watch}
            returnTarget={returnTarget}
          />
        )}
        {appSource && (
          <View style={[styles.viewer, !embedded && topInset, bottomInset]}>
            <View style={styles.screenToolbar}>
              <Button size="md" variant="ghost" onPress={backToWorkspace}>
                Back
              </Button>
              <Text style={styles.sourceTitle} numberOfLines={1}>
                {appSource.title}
              </Text>
              <Button size="md" variant="outline" onPress={stop}>
                Stop app
              </Button>
            </View>
            <RemoteAppViewer
              key={`${serverId}:${appSource.sourceId}`}
              serverId={serverId}
              sourceId={appSource.sourceId}
              title={appSource.title}
              grant="view"
            />
          </View>
        )}
        <ScrollView style={running || appSource ? styles.hidden : undefined}>
          <DesktopSessionPrompts
            serverId={serverId}
            connected={connected}
            availability={availability}
            linkedScreenId={linkedScreenId}
            onOpen={start}
          />
          {autoError ? (
            <Text style={styles.feedback} accessibilityRole="alert">
              {autoError}
            </Text>
          ) : null}
          <DesktopSourceChooser
            availability={availability}
            hostName={title}
            hostPlatform={host?.platform}
            connected={connected}
            onChoose={start}
            onEditApps={editApps}
            apps={apps}
            status={desktopStatus}
            virtualBusy={virtualDisplay.busy}
            virtualError={virtualDisplay.error}
            onCreateVirtual={connected ? virtualDisplay.create : undefined}
            onRemoveVirtual={connected ? virtualDisplay.remove : undefined}
            onChangeVirtual={connected ? virtualDisplay.change : undefined}
          />
          <View style={setup ? undefined : styles.hidden}>
            <DesktopSettings serverId={serverId} />
          </View>
        </ScrollView>
      </View>
    </HostIdlePreview>
  );
}
