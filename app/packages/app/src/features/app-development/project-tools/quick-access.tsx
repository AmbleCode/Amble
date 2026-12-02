import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useHostApps } from "@/features/remote-desktop/host-apps";
import { useHostFeature } from "@/runtime/host-features";
import { useHosts, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspace, useWorkspaceKeys } from "@/stores/session-store-hooks";
import { browsedProjectToolChoice } from "./discovery";
import { projectToolsStyles } from "./components";
import { ProjectToolsEntry } from "./view";

interface Props {
  serverId: string;
  query: string;
  onOpen(source: StreamSource, focus: boolean): void;
}

/** Discovery stays beside saved apps; registration and launch retain the project owner. */
export function QuickAccessProjectTools(props: Props) {
  const active = useRetainedPanelActive();
  const connected = useHostRuntimeIsConnected(props.serverId);
  const supported = useHostFeature(props.serverId, "streamRemoteApp");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[props.serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  return (
    <QuickAccessDiscovery
      key={props.serverId}
      {...props}
      enabled={active && connected && supported && canManage}
    />
  );
}

function QuickAccessDiscovery({ serverId, query, onOpen, enabled }: Props & { enabled: boolean }) {
  const discovery = useHostFeature(serverId, "projectToolDiscovery");
  const hostApps = useHostFeature(serverId, "hostApps");
  const documentLaunch = useHostFeature(serverId, "streamAppDocumentLaunch");
  const needle = query.trim().toLocaleLowerCase();
  const searching = enabled && !!needle && discovery && hostApps && documentLaunch;
  const { state, reload } = useHostApps(serverId, searching);
  const [review, setReview] = useState<{ application?: HostApp; visible: boolean } | null>(null);
  const close = useCallback(
    () => setReview((current) => current && { ...current, visible: false }),
    [],
  );
  const chooseProject = useCallback(() => setReview({ visible: true }), []);
  const chooseApp = useCallback(
    (application: HostApp) => setReview({ application, visible: true }),
    [],
  );
  const retry = useCallback(() => void reload(), [reload]);
  const apps = useMemo(
    () =>
      state.status === "loaded" && state.supported
        ? state.apps.filter(
            (app) =>
              app.name.toLocaleLowerCase().includes(needle) &&
              browsedProjectToolChoice(app, { files: [], unity: false, truncated: false }),
          )
        : [],
    [state, needle],
  );
  return (
    <>
      {searching ? (
        <View style={projectToolsStyles.discovery} testID="quick-access-installed-apps">
          <Text style={projectToolsStyles.note}>Installed on this computer</Text>
          {state.status === "loading" ? (
            <Text style={projectToolsStyles.note}>Searching installed applications…</Text>
          ) : null}
          {state.status === "error" || (state.status === "loaded" && !state.supported) ? (
            <>
              <Text style={projectToolsStyles.note} accessibilityRole="alert">
                Installed applications could not be checked. (PROJECT_TOOLS_UNAVAILABLE)
              </Text>
              <Button variant="ghost" onPress={retry}>
                Retry discovery
              </Button>
            </>
          ) : null}
          {state.status === "loaded" && state.supported && apps.length === 0 ? (
            <Text style={projectToolsStyles.note}>
              No installed applications match this search.
            </Text>
          ) : null}
          <ScrollView style={projectToolsStyles.discoveredList} nestedScrollEnabled>
            {apps.map((app) => (
              <InstalledApp key={app.id} app={app} onSelect={chooseApp} />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {enabled ? (
        <Button size="sm" variant="ghost" onPress={chooseProject}>
          Open a project in an application…
        </Button>
      ) : null}
      {review ? (
        <QuickAccessReview
          key={review.application?.id ?? "saved"}
          visible={enabled && review.visible}
          serverId={serverId}
          application={review.application}
          onOpen={onOpen}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function InstalledApp({ app, onSelect }: { app: HostApp; onSelect(app: HostApp): void }) {
  const select = useCallback(() => onSelect(app), [app, onSelect]);
  return (
    <Button variant="ghost" onPress={select} accessibilityLabel={`Choose installed ${app.name}`}>
      {app.name}
    </Button>
  );
}

function QuickAccessReview({
  visible,
  serverId,
  application,
  onOpen,
  onClose,
}: Omit<Props, "query"> & { visible: boolean; application?: HostApp; onClose(): void }) {
  const workspaceIds = useWorkspaceKeys(serverId);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [visited, setVisited] = useState<string[]>([]);
  const workspace = useWorkspace(serverId, workspaceId);
  const host = useHosts().find((entry) => entry.serverId === serverId);
  const computerName = host ? hostDisplayName(host) : "the selected computer";
  const header = useMemo(
    () => ({
      title: application?.name ?? "Open a project",
      subtitle: <Text style={projectToolsStyles.note}>{computerName}</Text>,
    }),
    [application, computerName],
  );
  const back = useCallback(() => setWorkspaceId(null), []);
  const selectWorkspace = useCallback((id: string) => {
    setWorkspaceId(id);
    setVisited((current) => (current.includes(id) ? current : [...current, id]));
  }, []);
  return (
    <>
      <AdaptiveModalSheet
        visible={visible && (!workspaceId || !workspace)}
        webOverlay
        header={header}
        onClose={onClose}
        desktopMaxWidth={600}
      >
        <ScrollView>
          <View style={projectToolsStyles.panel}>
            <Text style={projectToolsStyles.note}>Choose the project or worktree to open.</Text>
            {workspaceIds.length === 0 ? (
              <Text style={projectToolsStyles.note}>
                Add a project on this computer to continue.
              </Text>
            ) : null}
            {workspaceIds.map((id) => (
              <WorkspaceChoice key={id} serverId={serverId} id={id} onSelect={selectWorkspace} />
            ))}
          </View>
        </ScrollView>
      </AdaptiveModalSheet>
      {visited.map((id) => (
        <ProjectToolsEntry
          key={id}
          serverId={serverId}
          workspaceId={id}
          active={visible && id === workspaceId}
          reviewVisible={visible && id === workspaceId && !!workspace}
          onBack={back}
          initialApplication={application}
          onClose={onClose}
          onOpenNative={onOpen}
        />
      ))}
    </>
  );
}

function WorkspaceChoice({
  serverId,
  id,
  onSelect,
}: {
  serverId: string;
  id: string;
  onSelect(id: string): void;
}) {
  const workspace = useWorkspace(serverId, id);
  const select = useCallback(() => onSelect(id), [id, onSelect]);
  if (!workspace) return null;
  return (
    <Button variant="ghost" onPress={select}>
      {workspace.projectDisplayName} · {workspace.name}
    </Button>
  );
}
