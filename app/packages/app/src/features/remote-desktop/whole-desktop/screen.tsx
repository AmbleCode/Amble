import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { useHosts, useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import {
  RemoteDesktopSection,
  RemoteAppsSection,
  RemoteAppViewer,
} from "@/features/remote-desktop/remote-app";
import { DesktopViewer } from "./viewer";
import { DesktopSourceChooser, type DesktopSource } from "./source-chooser";
import { DesktopSettings } from "./settings";
import { styles } from "./styles";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { useAutoOpenDesktopTarget, type AutoOpenTarget } from "./use-auto-open";
import { DesktopChooserToolbar } from "./chooser-toolbar";
import { useVirtualDisplay } from "./use-virtual-display";
import { useVirtualDisplaySetup } from "./use-virtual-display-setup";
import { setRemoteDesktopHandoff } from "./handoff";
import { DesktopSessionPrompts } from "./session-experience/session-prompts";
import { resumeIntents } from "./session-experience/use-resume-intent";
import { HostIdlePreview } from "@/features/preview-lifecycle/preview-idle";

export function RemoteDesktopScreen({
  serverId,
  embedded = false,
  autoOpen,
  panelInstanceId,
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
  const [activeTarget, setActiveTarget] = useState<
    | { serverId: string; kind: "desktop"; source: DesktopSource | null }
    | { serverId: string; kind: "app"; source: StreamSource }
    | null
  >(null);
  const previousServerId = useRef(serverId);
  useEffect(() => {
    if (previousServerId.current === serverId) return;
    previousServerId.current = serverId;
    setActiveTarget(null);
  }, [serverId]);
  const [setup, setSetup] = useState(false);
  const [revision, setRevision] = useState(0);
  const [availability, setAvailability] = useState<StreamDesktopAvailability | null>(null);
  useEffect(() => setAvailability(null), [serverId]);
  const [autoError, setAutoError] = useState("");
  const [appQuery, setAppQuery] = useState({ serverId, value: "" });
  const [paneHeight, setPaneHeight] = useState(640);
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const router = useRouter();
  const host = useHosts().find((entry) => entry.serverId === serverId);
  const title = host ? hostDisplayName(host) : "Computer";
  const goBack = useCallback(
    () => (router.canGoBack() ? router.back() : router.replace("/open-project")),
    [router],
  );
  const toggleSetup = useCallback(() => setSetup((value) => !value), []);
  const stop = useCallback(() => {
    if (panelInstanceId) setRemoteDesktopHandoff(serverId, panelInstanceId, null);
    setActiveTarget(null);
  }, [panelInstanceId, serverId]);
  const watch = useMemo(
    () =>
      watchAgentId
        ? {
            agentId: watchAgentId,
            onBack: () => {
              stop();
              goBack();
            },
          }
        : undefined,
    [goBack, stop, watchAgentId],
  );
  const start = useCallback(
    (next: DesktopSource) => {
      resumeIntents.remember(serverId, next.id);
      if (panelInstanceId)
        setRemoteDesktopHandoff(serverId, panelInstanceId, { kind: "desktop", screenId: next.id });
      setActiveTarget((current) =>
        current?.serverId === serverId ? current : { serverId, kind: "desktop", source: next },
      );
    },
    [panelInstanceId, serverId],
  );
  const startLegacy = useCallback(() => {
    if (panelInstanceId) setRemoteDesktopHandoff(serverId, panelInstanceId, { kind: "legacy" });
    setActiveTarget((current) =>
      current?.serverId === serverId ? current : { serverId, kind: "desktop", source: null },
    );
  }, [panelInstanceId, serverId]);
  const startApp = useCallback(
    (next: StreamSource) => {
      if (panelInstanceId)
        setRemoteDesktopHandoff(serverId, panelInstanceId, {
          kind: "host-app",
          sourceId: next.sourceId,
        });
      setActiveTarget((current) =>
        current?.serverId === serverId ? current : { serverId, kind: "app", source: next },
      );
    },
    [panelInstanceId, serverId],
  );
  const onScreenChange = useCallback(
    (screenId: string) => {
      if (panelInstanceId)
        setRemoteDesktopHandoff(serverId, panelInstanceId, { kind: "desktop", screenId });
    },
    [panelInstanceId, serverId],
  );
  const onRouteChange = useCallback(
    (mode: "native" | "legacy", screenId?: string) => {
      if (!panelInstanceId) return;
      if (mode === "legacy") {
        setRemoteDesktopHandoff(serverId, panelInstanceId, { kind: "legacy" });
        return;
      }
      setRemoteDesktopHandoff(
        serverId,
        panelInstanceId,
        screenId ? { kind: "desktop", screenId } : null,
      );
    },
    [panelInstanceId, serverId],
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
    onLegacy: startLegacy,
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
  const virtualSetup = useVirtualDisplaySetup({ serverId, onFinished: refresh });
  const changeVirtual = useMemo(
    () => (connected ? virtualDisplay.change : undefined),
    [connected, virtualDisplay.change],
  );
  const measurePane = useCallback((event: { nativeEvent: { layout: { height: number } } }) => {
    const height = event.nativeEvent.layout.height;
    setPaneHeight((current) => (Math.abs(current - height) > 2 ? height : current));
  }, []);
  const editApps = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, "remote-desktop")),
    [router, serverId],
  );
  const updateAppQuery = useCallback(
    (value: string) => setAppQuery({ serverId, value }),
    [serverId],
  );
  const apps = useMemo(
    () => (
      <RemoteAppsSection
        key={revision}
        serverId={serverId}
        onOpen={startApp}
        searchable
        quickAccess
        initialSearchQuery={appQuery.serverId === serverId ? appQuery.value : ""}
        onSearchQueryChange={updateAppQuery}
        listMaxHeight={Math.min(320, Math.max(120, paneHeight * 0.4))}
        onAddApps={editApps}
      />
    ),
    [revision, serverId, startApp, paneHeight, appQuery, updateAppQuery, editApps],
  );
  const activeForHost = activeTarget?.serverId === serverId ? activeTarget : null;
  const showSources = activeForHost === null;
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
  const gateway = useMemo(
    () =>
      availability?.available && availability.protocol !== "native" && Platform.OS === "web" ? (
        <Button size="sm" variant="outline" onPress={startLegacy}>
          Open saved desktop gateway
        </Button>
      ) : null,
    [availability, startLegacy],
  );
  return (
    <HostIdlePreview
      serverId={serverId}
      identity={JSON.stringify([serverId, activeForHost])}
      enabled={!embedded && Boolean(activeForHost)}
      onIdle={stop}
    >
      <View style={styles.screen} onLayout={measurePane}>
        {showSources && (
          <DesktopChooserToolbar
            embedded={embedded}
            setup={setup}
            onBack={goBack}
            onToggleSetup={toggleSetup}
            onRefresh={refresh}
          />
        )}
        {activeForHost?.kind === "desktop" && (
          <DesktopViewer
            serverId={serverId}
            title={title}
            source={activeForHost.source}
            panelInstanceId={panelInstanceId}
            hostPlatform={host?.platform}
            onScreenChange={onScreenChange}
            onRouteChange={onRouteChange}
            onStop={stop}
            watch={watch}
          />
        )}
        {activeForHost?.kind === "app" && (
          <View style={styles.viewer}>
            <RemoteAppViewer
              key={`${serverId}:${activeForHost.source.sourceId}`}
              serverId={serverId}
              sourceId={activeForHost.source.sourceId}
              title={activeForHost.source.title}
              grant={activeForHost.source.controlAvailable === true ? "control" : "view"}
              viewingStatusId={`${serverId}:${panelInstanceId ?? "default"}`}
              onDisconnect={stop}
            />
          </View>
        )}
        <View style={showSources ? styles.sourceArea : styles.hidden}>
          <ScrollView style={styles.sourceScroll}>
            {showSources && (
              <>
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
                  key={serverId}
                  availability={availability}
                  hostName={title}
                  hostPlatform={host?.platform}
                  connected={connected}
                  onChoose={start}
                  onEditApps={editApps}
                  apps={apps}
                  status={desktopStatus}
                  gateway={gateway}
                  virtualBusy={virtualDisplay.busy}
                  virtualError={virtualDisplay.error}
                  onCreateVirtual={connected ? virtualDisplay.create : undefined}
                  onRemoveVirtual={connected ? virtualDisplay.remove : undefined}
                  onChangeVirtual={changeVirtual}
                  virtualSetup={virtualSetup.available ? virtualSetup : undefined}
                />
              </>
            )}
            <View style={setup ? undefined : styles.hidden}>
              <DesktopSettings serverId={serverId} />
            </View>
          </ScrollView>
        </View>
      </View>
    </HostIdlePreview>
  );
}
