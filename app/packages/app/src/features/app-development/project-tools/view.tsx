import { useCallback, useMemo, useRef, useState } from "react";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import { Text } from "react-native";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { useRetainedPanelActive } from "@/components/retained-panel";
import {
  useHosts,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { useWorkspace } from "@/stores/session-store-hooks";
import { useSessionStore } from "@/stores/session-store";
import { HostAppPickerSheet } from "@/features/remote-desktop/host-apps";
import { hostDisplayName } from "@/types/host-connection";
import {
  REMOTE_APP_LAN_ONLY_ON_APPLE,
  remoteAppBlockReason,
} from "@/features/remote-desktop/remote-app/catalog/index";
import { useProjectToolsController } from "./controller";
import { ProjectToolActions, ProjectToolsContent, projectToolsStyles } from "./components";

interface Props {
  reviewVisible?: boolean;
  onBack?(): void;
  initialApplication?: HostApp;
  onClose?(): void;
  serverId: string;
  workspaceId: string;
  active?: boolean;
  onOpenNative(source: StreamSource, focus: boolean): void;
}
function useDraftWorkspace(
  serverId: string,
  workspaceId: string,
  workspace: ReturnType<typeof useWorkspace>,
) {
  const retained = useRef<{
    serverId: string;
    workspaceId: string;
    workspace: NonNullable<typeof workspace>;
  } | null>(null);
  if (workspace) retained.current = { serverId, workspaceId, workspace };
  if (workspace) return workspace;
  if (retained.current?.serverId !== serverId || retained.current.workspaceId !== workspaceId)
    return null;
  return retained.current.workspace;
}
export function ProjectToolsEntry(props: Props) {
  const client = useHostRuntimeClient(props.serverId);
  const connected = useHostRuntimeIsConnected(props.serverId);
  const liveWorkspace = useWorkspace(props.serverId, props.workspaceId);
  const workspace = useDraftWorkspace(props.serverId, props.workspaceId, liveWorkspace);
  const supported = useHostFeature(props.serverId, "streamRemoteApp");
  const retainedActive = useRetainedPanelActive();
  const canManage = useSessionStore(
    (state) =>
      state.sessions[props.serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  // Project tools are saved per project, so a workspace without one has none.
  if (!workspace?.projectId) return null;
  const enabled =
    props.active !== false &&
    retainedActive &&
    canManage &&
    supported &&
    connected &&
    !!client &&
    !!liveWorkspace;
  return (
    <ProjectToolsScope
      key={JSON.stringify([
        props.serverId,
        props.workspaceId,
        workspace.projectId,
        workspace.workspaceDirectory,
      ])}
      {...props}
      client={client ?? null}
      enabled={enabled}
      projectId={workspace.projectId}
      root={workspace.workspaceDirectory}
      projectName={
        props.reviewVisible === undefined
          ? (workspace.projectDisplayName ?? workspace.name)
          : [...new Set([workspace.projectDisplayName ?? workspace.name, workspace.name])].join(
              " · ",
            )
      }
    />
  );
}
function ProjectToolsScope({
  reviewVisible,
  onBack,
  initialApplication,
  onClose,
  serverId,
  workspaceId,
  client,
  projectId,
  root,
  projectName,
  onOpenNative,
  enabled,
}: Props & {
  client: NonNullable<ReturnType<typeof useHostRuntimeClient>> | null;
  enabled: boolean;
  projectId: string;
  root: string;
  projectName: string;
}) {
  const documentSupported = useHostFeature(serverId, "streamAppDocumentLaunch");
  const discoveryFeature = useHostFeature(serverId, "projectToolDiscovery");
  const hostAppsSupported = useHostFeature(serverId, "hostApps");
  const discoverySupported = discoveryFeature && hostAppsSupported;
  const hosts = useHosts();
  const computer = hosts.find((host) => host.serverId === serverId);
  const computerName = computer ? hostDisplayName(computer) : "the selected computer";
  const connection = useHostRuntimeSnapshot(serverId)?.activeConnection;
  const blocked = !!remoteAppBlockReason({
    connected: true,
    appleLanOnly: REMOTE_APP_LAN_ONLY_ON_APPLE,
    connection,
  });
  const controller = useProjectToolsController({
    initialApplication,
    onClose,
    serverId,
    workspaceId,
    client,
    enabled,
    projectId,
    root,
    documentSupported,
    discoverySupported,
    blocked,
    onOpenNative,
  });
  const [browsing, setBrowsing] = useState(false);
  const showBrowse = useCallback(() => setBrowsing(true), []);
  const closeBrowse = useCallback(() => setBrowsing(false), []);
  const { close } = controller;
  const closeReview = useCallback(() => {
    setBrowsing(false);
    close();
  }, [close]);
  const { browseSelect } = controller;
  const selectBrowsedApp = useCallback(
    (app: HostApp) => {
      browseSelect(app);
      setBrowsing(false);
    },
    [browseSelect],
  );
  const header = useMemo(
    () => ({
      title: "Open an application",
      back: onBack
        ? { onPress: onBack, accessibilityLabel: "Change project or worktree" }
        : undefined,
      subtitle: (
        <Text style={projectToolsStyles.note}>
          {projectName} · {computerName}
        </Text>
      ),
    }),
    [projectName, computerName, onBack],
  );
  const footer = useMemo(() => <ProjectToolActions controller={controller} />, [controller]);
  if (!enabled) return null;
  return (
    <>
      {reviewVisible === undefined ? (
        <Button size="sm" variant="ghost" onPress={controller.show} testID="project-tools-open">
          {controller.entryLabel}
        </Button>
      ) : null}
      <AdaptiveModalSheet
        webOverlay
        visible={reviewVisible ?? controller.visible}
        onClose={closeReview}
        desktopMaxWidth={680}
        header={header}
        footer={footer}
        testID="project-tools-sheet"
      >
        <ScrollView contentContainerStyle={projectToolsStyles.panel}>
          <ProjectToolsContent
            controller={controller}
            computerName={computerName}
            onBrowse={showBrowse}
          />
        </ScrollView>
      </AdaptiveModalSheet>
      {browsing && (reviewVisible ?? controller.visible) && discoverySupported ? (
        <HostAppPickerSheet
          key={serverId}
          serverId={serverId}
          onClose={closeBrowse}
          onSelect={selectBrowsedApp}
        />
      ) : null}
    </>
  );
}
