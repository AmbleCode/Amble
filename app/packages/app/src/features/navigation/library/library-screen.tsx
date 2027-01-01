import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useRouter } from "expo-router";
import { useStudioComposition } from "@/features/app-development/vscode-studio/composition/index";
import { useHostFeature, useHostFeatureMap } from "@/runtime/host-features";
import {
  getHostRuntimeStore,
  useHosts,
  useHostRuntimeConnectionStatuses,
  useHostRuntimeConnectionWarnings,
} from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { ALL_HOSTS_OPTION_ID } from "@/components/hosts/host-picker";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import { HostedChatPicker } from "@/features/providers/hosted/chat";
import { NewWorkspaceScreen } from "@/screens/new-workspace-screen";
import { useHostChooser } from "@/hosts/host-chooser";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { PairDeviceModal } from "@/devices";
import { MobileHostCard, MobileHostPickerSheet } from "@/features/navigation/product-navigation";
import { CommunityLinks } from "@/components/community-links";
import { StartTiles, useHasNoProjects } from "@/features/navigation/start-screen";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useMobileHostSelection } from "@/stores/mobile-host-selection-store";
import {
  buildNewWorkspaceRoute,
  buildOpenProjectRoute,
  buildProjectSettingsRoute,
  buildSettingsAddHostRoute,
  buildClientHostSettingsRoute,
  buildSettingsHostRoute,
  buildSettingsHostSectionRoute,
} from "@/utils/host-routes";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { usePanelStore } from "@/stores/panel-store";
import { LibraryContent } from "./library-content";
import { LibraryConnectionNotices, type LibraryConnectionHost } from "./library-connection-notice";
import { LibraryProjectMenu } from "./library-project-menu";
import {
  filterLibraryProjects,
  resolveLibraryProjectOpenTarget,
  type LibraryFilter,
  type LibraryProjectView,
} from "./model";
import { useLibraryData } from "./use-library-data";
import { LibraryNoComputerActions } from "./no-computer-actions";

/**
 * The central Library: a scannable project list with real activity ordering, the existing
 * create/open/import/provider/pair owners, and the real connection state of the computers
 * in view. Browsing it never starts a provider or preview.
 */
export function LibraryScreen() {
  const studio = useStudioComposition();
  const router = useRouter();
  const isCompact = useIsCompactFormFactor();

  const openProjectPicker = useOpenAddProject();
  const chooseHost = useHostChooser();
  const localServerId = useLocalDaemonServerId();
  const selectedMobileServerIds = useMobileHostSelection((state) => state.serverIds);
  const closeMobileSidebar = usePanelStore((state) => state.showMobileAgent);

  const [query, setQuery] = useState("");
  const [chatComposerFullscreen, setChatComposerFullscreen] = useState(false);
  // Creation publishes the workspace before navigation; keep its composer alive through that update.
  const [submittedChatServerId, setSubmittedChatServerId] = useState<string | null>(null);
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [isPairDeviceOpen, setIsPairDeviceOpen] = useState(false);
  const [selectedHostId, setSelectedHostId] = useState<string>(ALL_HOSTS_OPTION_ID);
  const [retryingServerIds, setRetryingServerIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );

  const hosts = useHosts();
  const hostServerIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const connectionStatuses = useHostRuntimeConnectionStatuses(hostServerIds);
  const connectionWarnings = useHostRuntimeConnectionWarnings(hostServerIds);
  const desktopCapabilities = useHostFeatureMap(hostServerIds, "streamWholeDesktop");
  const appCapabilities = useHostFeatureMap(hostServerIds, "streamRemoteApp");
  const _computerViewHosts = useMemo(
    () =>
      hosts.filter(
        (host) =>
          desktopCapabilities.get(host.serverId) === true ||
          appCapabilities.get(host.serverId) === true,
      ),
    [hosts, desktopCapabilities, appCapabilities],
  );
  const hostOptions = useMemo(
    () => hosts.map((host) => ({ serverId: host.serverId, label: hostDisplayName(host) })),
    [hosts],
  );
  // A computer that left the host list falls back to "all" instead of showing an empty selection.
  const selectedServerId = useMemo(() => {
    if (selectedHostId === ALL_HOSTS_OPTION_ID) return null;
    return hostServerIds.includes(selectedHostId) ? selectedHostId : null;
  }, [hostServerIds, selectedHostId]);

  const data = useLibraryData(selectedServerId);

  // The computers whose projects are actually listed, so the connection summary and notices
  // describe what the person is looking at rather than every saved computer.
  const scopeServerIds = useMemo(() => {
    if (isCompact) {
      return selectedMobileServerIds.length > 0 ? selectedMobileServerIds : hostServerIds;
    }
    return selectedServerId ? [selectedServerId] : hostServerIds;
  }, [hostServerIds, isCompact, selectedMobileServerIds, selectedServerId]);
  const scopeHosts = useMemo<LibraryConnectionHost[]>(() => {
    const scope = new Set(scopeServerIds);
    return hosts
      .filter((host) => scope.has(host.serverId))
      .map((host) => ({ serverId: host.serverId, label: hostDisplayName(host) }));
  }, [hosts, scopeServerIds]);
  const connectedHostCount = useMemo(
    () => scopeServerIds.filter((serverId) => connectionStatuses.get(serverId) === "online").length,
    [connectionStatuses, scopeServerIds],
  );
  const attentionHostCount = useMemo(
    () => scopeServerIds.filter((serverId) => connectionWarnings.has(serverId)).length,
    [connectionWarnings, scopeServerIds],
  );

  const preferredHostId = isCompact
    ? (selectedMobileServerIds[0] ?? localServerId ?? undefined)
    : (selectedServerId ?? undefined);
  const chatServerId = preferredHostId ?? localServerId ?? hostServerIds[0] ?? null;
  const supportsChat = useHostFeature(chatServerId, "ambleChatWorkspaces");

  const visibleProjects = useMemo(() => {
    return filterLibraryProjects({
      projects: data.allProjects,
      query,
      filter,
      now: Date.now(),
      hostNamesByServerId: data.hostNamesByServerId,
    });
  }, [data.allProjects, data.hostNamesByServerId, filter, query]);

  const handleCreateProject = useCallback(() => {
    openProjectPicker(preferredHostId);
  }, [openProjectPicker, preferredHostId]);

  const handleOpenProject = useCallback(
    (project: LibraryProjectView) => {
      const target = resolveLibraryProjectOpenTarget(project);
      if (!target) return;
      closeMobileSidebar();
      if (target.kind === "workspace") {
        navigateToWorkspace({ serverId: target.serverId, workspaceId: target.workspaceId });
        return;
      }
      router.push(
        buildNewWorkspaceRoute({
          serverId: target.serverId,
          projectId: target.projectId,
          sourceDirectory: target.sourceDirectory,
          displayName: target.displayName,
        }),
      );
    },
    [closeMobileSidebar, router],
  );

  /** Details opens the existing project settings, preferring a computer that is online. */
  const handleOpenProjectDetails = useCallback(
    (project: LibraryProjectView) => {
      const onlineHost = project.hosts.find(
        (host) => connectionStatuses.get(host.serverId) === "online",
      );
      const host = onlineHost ?? project.hosts[0];
      if (!host) return;
      closeMobileSidebar();
      router.push(buildProjectSettingsRoute(host.serverId, host.projectId));
    },
    [closeMobileSidebar, connectionStatuses, router],
  );

  const handleSetupProviders = useCallback(() => {
    if (preferredHostId) {
      router.push(buildSettingsHostSectionRoute(preferredHostId, "ai"));
      return;
    }
    chooseHost({
      title: "Choose a computer",
      onChooseHost: (serverId) => {
        router.push(buildSettingsHostSectionRoute(serverId, "ai"));
      },
    });
  }, [chooseHost, preferredHostId, router]);

  const handleOpenPairDevice = useCallback(() => setIsPairDeviceOpen(true), []);
  const handleClosePairDevice = useCallback(() => setIsPairDeviceOpen(false), []);

  const hasNoProjects = useHasNoProjects();
  const startTiles = useMemo(
    () =>
      hasNoProjects ? (
        <StartTiles
          onAddProject={handleCreateProject}
          onSetupProviders={handleSetupProviders}
          onPairDevice={localServerId ? handleOpenPairDevice : null}
        />
      ) : undefined,
    [hasNoProjects, handleCreateProject, handleSetupProviders, handleOpenPairDevice, localServerId],
  );

  const handleAddHost = useCallback(() => {
    closeMobileSidebar();
    if (studio) {
      studio.connect();
      return;
    }
    router.push(buildSettingsAddHostRoute(Date.now()));
  }, [closeMobileSidebar, router, studio]);

  /**
   * Retry runs the existing host probe cycle. The runtime snapshot carries the real outcome;
   * the pending state clears when that operation settles, and never claims success locally.
   */
  const handleRetryConnection = useCallback((serverId: string) => {
    setRetryingServerIds((previous) => {
      const next = new Set(previous);
      next.add(serverId);
      return next;
    });
    void getHostRuntimeStore()
      .runProbeCycleNow(serverId)
      .catch(() => {})
      .finally(() => {
        setRetryingServerIds((previous) => {
          if (!previous.has(serverId)) return previous;
          const next = new Set(previous);
          next.delete(serverId);
          return next;
        });
      });
  }, []);

  /** The existing connection owner for a computer: its saved connections and access state. */
  const handleReviewConnection = useCallback(
    (serverId: string) => {
      router.push(buildClientHostSettingsRoute(serverId));
    },
    [router],
  );

  /** The existing host details surface, which carries the connection diagnostics. */
  const handleOpenConnectionDetails = useCallback(
    (serverId: string) => {
      router.push(buildSettingsHostRoute(serverId));
    },
    [router],
  );

  /** The picker sheet's settings row opens that computer's own host settings. */
  const handleOpenHostSettings = useCallback(
    (serverId: string) => {
      closeMobileSidebar();
      router.push(buildSettingsHostRoute(serverId));
    },
    [closeMobileSidebar, router],
  );

  /** Device access belongs to the computer this install runs, so only that install offers it. */
  const handleOpenDeviceAccess = useCallback(
    (serverId: string) => {
      closeMobileSidebar();
      router.push(buildSettingsHostSectionRoute(serverId, "devices"));
    },
    [closeMobileSidebar, router],
  );

  const hostCard = useMemo(
    () => (isCompact && data.hasHosts ? <MobileHostCard onAddHost={handleAddHost} /> : null),
    [data.hasHosts, handleAddHost, isCompact],
  );

  const connectionNotices = useMemo(
    () => (
      <LibraryConnectionNotices
        hosts={scopeHosts}
        onRetry={handleRetryConnection}
        onReview={handleReviewConnection}
        onOpenDetails={handleOpenConnectionDetails}
        retryingServerIds={retryingServerIds}
      />
    ),
    [
      handleOpenConnectionDetails,
      handleRetryConnection,
      handleReviewConnection,
      retryingServerIds,
      scopeHosts,
    ],
  );

  const renderProjectActions = useCallback(
    (project: LibraryProjectView) => <LibraryProjectMenu project={project} />,
    [],
  );

  const community = useMemo(() => <CommunityLinks />, []);
  const noComputerActions = useMemo(() => <LibraryNoComputerActions />, []);
  const handleChatSubmission = useCallback(
    () => setSubmittedChatServerId(chatServerId),
    [chatServerId],
  );
  const handleChatOpened = useCallback(() => setSubmittedChatServerId(null), []);
  const hostedPicker = useMemo(
    () => (chatServerId ? <HostedChatPicker serverId={chatServerId} /> : undefined),
    [chatServerId],
  );
  const chatComposer = useMemo(() => {
    if (!supportsChat || !chatServerId) return undefined;
    if ((data.allProjects.length > 0 || data.isLoading) && submittedChatServerId !== chatServerId)
      return undefined;
    return (
      <NewWorkspaceScreen
        key={chatServerId}
        serverId={chatServerId}
        presentation="library-chat"
        composerHeader={hostedPicker}
        // Without its own route the composer counts every send as made after leaving it.
        activePathname={buildOpenProjectRoute()}
        onComposerFullscreenChange={setChatComposerFullscreen}
        onSubmissionStart={handleChatSubmission}
        onConversationOpened={handleChatOpened}
        draftId={`library-chat-${chatServerId}`}
      />
    );
  }, [
    supportsChat,
    chatServerId,
    data.allProjects.length,
    data.isLoading,
    submittedChatServerId,
    hostedPicker,
    handleChatSubmission,
    handleChatOpened,
  ]);

  return (
    <View style={styles.root} testID="library-root">
      <LibraryContent
        isCompact={isCompact}
        query={query}
        onQueryChange={setQuery}
        filter={filter}
        onFilterChange={setFilter}
        projects={visibleProjects}
        totalProjectCount={data.allProjects.length}
        iconDataByViewKey={data.iconDataByViewKey}
        hostNamesByServerId={data.hostNamesByServerId}
        hostFilterHosts={hostOptions}
        selectedHostId={selectedServerId ?? ALL_HOSTS_OPTION_ID}
        onSelectHost={setSelectedHostId}
        connectedHostCount={connectedHostCount}
        attentionHostCount={attentionHostCount}
        isLoading={data.isLoading}
        hasHosts={data.hasHosts}
        onAddComputer={handleAddHost}
        onCreateProject={handleCreateProject}
        chatComposer={chatComposer}
        chatComposerFullscreen={Boolean(chatComposer) && chatComposerFullscreen}
        noComputerActions={noComputerActions}
        startTiles={startTiles}
        onSetupProviders={handleSetupProviders}
        onPairDevice={localServerId ? handleOpenPairDevice : null}
        onOpenProject={handleOpenProject}
        onOpenProjectDetails={handleOpenProjectDetails}
        onRefresh={data.refreshAll}
        renderProjectActions={renderProjectActions}
        connectionNotices={connectionNotices}
        hostCard={hostCard}
        community={community}
      />
      {isCompact && data.hasHosts ? (
        // The card above only opens this sheet; without it the phone's computer selector is inert.
        <MobileHostPickerSheet
          onAddHost={handleAddHost}
          onOpenHostSettings={handleOpenHostSettings}
          onOpenDeviceAccess={localServerId ? handleOpenDeviceAccess : undefined}
        />
      ) : null}
      <PairDeviceModal
        serverId={localServerId ?? ""}
        visible={isPairDeviceOpen}
        onClose={handleClosePairDevice}
        testID="library-pair-device-modal"
      />
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  root: { flex: 1 },
}));
