import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import equal from "fast-deep-equal";
import { useStoreWithEqualityFn } from "zustand/traditional";
import {
  getHostRuntimeStore,
  useHostRuntimeSnapshot,
  useHosts,
  useHostRegistryLoaded,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { generateMessageId } from "@/types/stream";
import { confirmDialog } from "@/utils/confirm-dialog";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { getAccountPairingGeneration } from "@/features/account-billing/account/pairing/index";
import { WorkspaceBoardPanel, type WorkspaceBoardWorkspace } from "./panel";
import {
  isWorktreeRelationshipsClient,
  type WorktreeRelationshipsPorts,
} from "./use-relationships";
import {
  createHostWorkspaceBoardPorts,
  isWorkspaceBoardClient,
  WorkspaceBoardHostModels,
} from "./host-models";

const EMPTY_WORKSPACES: readonly WorkspaceBoardWorkspace[] = [];
const HostModelsContext = createContext<WorkspaceBoardHostModels | null>(null);

function useDisposeHostModels(models: WorkspaceBoardHostModels | null) {
  const lease = useMemo(() => ({ models, generation: 0 }), [models]);
  useEffect(() => {
    const generation = ++lease.generation;
    return () => {
      queueMicrotask(() => {
        if (lease.generation === generation) lease.models?.close();
      });
    };
  }, [lease]);
}

function createHostModels() {
  return new WorkspaceBoardHostModels((serverId) =>
    createHostWorkspaceBoardPorts(serverId, {
      read(id) {
        const snapshot = getHostRuntimeStore().getSnapshot(id);
        const info = useSessionStore.getState().sessions[id]?.serverInfo;
        return {
          client: isWorkspaceBoardClient(snapshot?.client) ? snapshot.client : null,
          generation: `${snapshot?.clientGeneration}:${snapshot?.connectionEpoch}`,
          online: snapshot?.connectionStatus === "online",
          canDevelop: info?.permissions?.includes("workspace.write") === true,
          authorityKey: `${getAccountPairingGeneration()}:${snapshot?.activeConnectionId}:${snapshot?.clientGeneration}`,
          supported:
            (info?.features as { workspaceBoard?: boolean } | undefined)?.workspaceBoard === true,
          localTasksSupported:
            (info?.features as { workspaceBoardLocalTasks?: boolean } | undefined)
              ?.workspaceBoardLocalTasks === true,
          cardActivitySupported:
            (info?.features as { workspaceBoardCardActivity?: boolean } | undefined)
              ?.workspaceBoardCardActivity === true,
        };
      },
      review: (input) =>
        confirmDialog({
          ...input,
          confirmLabel: input.title === "Delete task" ? "Delete task" : "Update task",
          cancelLabel: "Keep editing",
        }),
      newRequestId: () => `board_${generateMessageId()}`,
    }),
  );
}

function useObserveBoardAuthorities(models: WorkspaceBoardHostModels, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const observe = () => models.observeAuthorities();
    const runtime = getHostRuntimeStore().subscribeAll(observe);
    const session = useSessionStore.subscribe(observe);
    observe();
    return () => {
      runtime();
      session();
    };
  }, [models, enabled]);
}

/** Optional decoration: unsupported hosts and failed reads simply show no badges. */
function createRelationshipPorts(serverId: string): WorktreeRelationshipsPorts {
  const read = () => {
    const runtime = getHostRuntimeStore().getSnapshot(serverId);
    const info = useSessionStore.getState().sessions[serverId]?.serverInfo;
    return {
      client: isWorktreeRelationshipsClient(runtime?.client) ? runtime.client : null,
      generation: `${runtime?.clientGeneration}:${runtime?.connectionEpoch}`,
      online: runtime?.connectionStatus === "online",
      allowed: info?.permissions?.includes("workspace.write") === true,
      supported:
        (info?.features as { worktreeRelationships?: boolean } | undefined)
          ?.worktreeRelationships === true,
    };
  };
  return {
    supports: () => {
      const state = read();
      return state.allowed && state.supported && state.online && state.client !== null;
    },
    newRequestId: () => `relationships_${generateMessageId()}`,
    async request(request) {
      const before = read();
      if (!before.client || !before.allowed || !before.supported || !before.online) {
        throw new Error("Worktree relationships are unavailable.");
      }
      const result = await before.client.worktreeRelationships(request);
      const after = read();
      if (before.client !== after.client || before.generation !== after.generation) {
        throw new Error("The connection changed.");
      }
      return result;
    },
  };
}

/** Optional provider for retained Workspace tools routes that unmount their content. */
export function WorkspaceBoardHostModelsProvider({ children }: { children: ReactNode }) {
  const [models] = useState(createHostModels);
  const hosts = useHosts();
  const loaded = useHostRegistryLoaded();
  useEffect(() => {
    if (loaded) models.retainHosts(hosts.map((host) => host.serverId));
  }, [loaded, hosts, models]);
  useDisposeHostModels(models);
  useObserveBoardAuthorities(models, true);
  return <HostModelsContext value={models}>{children}</HostModelsContext>;
}

export interface HostWorkspaceBoardPanelProps {
  serverId: string;
  projectId: string;
  workspaceId?: string;
  active?: boolean;
  /** Focuses the existing Add status form without changing the board. */
  addColumnIntent?: number;
}

/**
 * Shared routes supply scope only. This adapter composes the existing host runtime,
 * workspace directory, session grants and navigation owners. It starts no agent and
 * performs no filesystem work.
 */
function useBoardScope(
  serverId: string,
  projectId: string,
  workspaceId: string | undefined,
  active: boolean,
) {
  const inheritedActive = useRetainedPanelActive();
  const isActive = active && inheritedActive;
  const provided = useContext(HostModelsContext);
  const [local] = useState(() => (provided ? null : createHostModels()));
  const models = provided ?? local!;
  useSyncExternalStore(models.subscribe, models.getVersion, models.getVersion);
  const snapshot = useHostRuntimeSnapshot(serverId);
  const hosts = useHosts();
  const registryLoaded = useHostRegistryLoaded();
  const info = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  const project = useSessionStore((state) =>
    projectId ? state.sessions[serverId]?.projects?.get(projectId) : undefined,
  );
  const workspace = useSessionStore((state) =>
    workspaceId ? state.sessions[serverId]?.workspaces.get(workspaceId) : undefined,
  );
  const canDevelop = canDevelopFor(info);
  const supported = supportsWorkspaceBoard(info);
  const hostKnown = hostKnownFor(hosts, serverId, registryLoaded);
  const clientCompatible = clientCompatibleFor(snapshot);
  const fixedProject = projectId || workspace?.projectId || "";
  const model = boardEligible(canDevelop, supported, hostKnown, clientCompatible)
    ? models.get(serverId, fixedProject)
    : null;
  const runtime = getHostRuntimeStore();
  const workspaces = useProjectWorkspaces(serverId, fixedProject);
  return {
    isActive,
    models,
    local,
    snapshot,
    hosts,
    registryLoaded,
    info,
    project,
    canDevelop,
    fixedProject,
    model,
    runtime,
    workspaces,
    notice: hostBoardNotice({ info, hostKnown, canDevelop, supported, clientCompatible }),
  };
}

function useBoardLifecycle(scope: ReturnType<typeof useBoardScope>, serverId: string) {
  const {
    isActive,
    canDevelop,
    runtime,
    info,
    models,
    registryLoaded,
    hosts,
    local,
    model,
    fixedProject,
    snapshot,
  } = scope;
  useEffect(() => {
    if (isActive && canDevelop) return runtime.acquireDirectoryDemand(serverId);
  }, [isActive, canDevelop, runtime, serverId]);
  useEffect(() => {
    if (info && !canDevelop) models.forget(serverId);
  }, [info, canDevelop, models, serverId]);
  useEffect(() => {
    if (registryLoaded) models.retainHosts(hosts.map((host) => host.serverId));
  }, [registryLoaded, hosts, models]);
  useDisposeHostModels(local);
  useObserveBoardAuthorities(models, local !== null);
  useEffect(() => {
    if (model && isActive && fixedProject && snapshot?.connectionStatus === "online")
      void model.load(fixedProject);
  }, [model, isActive, fixedProject, snapshot?.connectionStatus, snapshot?.clientGeneration]);
}

export function HostWorkspaceBoardPanel({
  serverId,
  projectId,
  workspaceId,
  active = true,
  addColumnIntent,
}: HostWorkspaceBoardPanelProps) {
  const scope = useBoardScope(serverId, projectId, workspaceId, active);
  useBoardLifecycle(scope, serverId);
  const { isActive, snapshot, hosts, info, project, fixedProject, model, workspaces, notice } =
    scope;
  const relationshipPorts = useMemo(() => createRelationshipPorts(serverId), [serverId]);
  const openWorkspace = useCallback(
    (id: string) => {
      navigateToWorkspace({ serverId, workspaceId: id, preserveFocusedTab: true });
    },
    [serverId],
  );

  const computerName = boardComputerName(hosts, info, serverId);
  const projectName = boardProjectName(project, workspaces);
  if (notice) return notice;
  if (!model) return null;
  const online = snapshot?.connectionStatus === "online";
  return (
    <View style={styles.root}>
      {!online ? (
        <Text style={styles.notice}>
          {computerName} is offline. The last board and your drafts are retained; reconnect before
          making changes.
        </Text>
      ) : null}
      <WorkspaceBoardPanel
        key={JSON.stringify([serverId, fixedProject])}
        model={model}
        computerName={computerName}
        projectName={projectName}
        workspaces={workspaces}
        relationshipPorts={relationshipPorts}
        active={isActive}
        addColumnIntent={isActive && online ? addColumnIntent : undefined}
        onOpenWorkspace={openWorkspace}
      />
    </View>
  );
}

function boardComputerName(
  hosts: readonly { serverId: string; label?: string | null }[],
  info: { hostname?: string | null } | null | undefined,
  serverId: string,
) {
  return hosts.find((host) => host.serverId === serverId)?.label ?? info?.hostname ?? serverId;
}

function boardProjectName(
  project: { projectCustomName?: string | null; projectDisplayName?: string | null } | undefined,
  workspaces: readonly WorkspaceBoardWorkspace[],
): string {
  return (
    project?.projectCustomName ||
    project?.projectDisplayName ||
    workspaces[0]?.projectDisplayName ||
    "Workspace board"
  );
}

function canDevelopFor(info: { permissions?: readonly string[] } | null | undefined): boolean {
  return info?.permissions?.includes("workspace.write") === true;
}

function supportsWorkspaceBoard(info: unknown): boolean {
  return (
    (info as { features?: { workspaceBoard?: boolean } } | undefined)?.features?.workspaceBoard ===
    true
  );
}

function hostKnownFor(
  hosts: readonly { serverId: string }[],
  serverId: string,
  registryLoaded: boolean,
): boolean {
  return !registryLoaded || hosts.some((host) => host.serverId === serverId);
}

function clientCompatibleFor(
  snapshot: { connectionStatus?: string; client?: unknown } | null | undefined,
): boolean {
  return (
    !snapshot || snapshot.connectionStatus !== "online" || isWorkspaceBoardClient(snapshot.client)
  );
}

function boardEligible(
  canDevelop: boolean,
  supported: boolean,
  hostKnown: boolean,
  clientCompatible: boolean,
): boolean {
  return canDevelop && supported && hostKnown && clientCompatible;
}

function hostBoardNotice({
  info,
  hostKnown,
  canDevelop,
  supported,
  clientCompatible,
}: {
  info: unknown;
  hostKnown: boolean;
  canDevelop: boolean;
  supported: boolean;
  clientCompatible: boolean;
}): ReactNode {
  if (!info)
    return <Text style={styles.text}>Connect to this computer to load workspace boards.</Text>;
  if (!hostKnown)
    return <Text style={styles.text}>This computer is no longer connected to Amble.</Text>;
  if (!canDevelop) {
    return (
      <Text style={styles.text}>
        Full Access is required for workspace boards on this computer.
      </Text>
    );
  }
  if (!supported) {
    return (
      <Text style={styles.text}>
        Workspace boards are unavailable on this computer. Update its Amble host to use manual
        project statuses.
      </Text>
    );
  }
  if (!clientCompatible) {
    return (
      <Text style={styles.text}>
        Update this Amble client to use workspace boards on this computer.
      </Text>
    );
  }
  return null;
}

export const HostWorkspaceBoardScreen = HostWorkspaceBoardPanel;

function useProjectWorkspaces(
  serverId: string,
  projectId: string,
): readonly WorkspaceBoardWorkspace[] {
  const select = useMemo(
    () => (state: ReturnType<typeof useSessionStore.getState>) => {
      if (!serverId || !projectId) return EMPTY_WORKSPACES;
      const map = state.sessions[serverId]?.workspaces;
      if (!map) return EMPTY_WORKSPACES;
      const rows: WorkspaceBoardWorkspace[] = [];
      for (const workspace of map.values()) {
        if (workspace.projectId !== projectId || workspace.archivingAt || workspace.background) {
          continue;
        }
        rows.push({
          id: workspace.id,
          name: workspace.name,
          title: workspace.title,
          projectId: workspace.projectId,
          projectDisplayName: workspace.projectDisplayName,
          parentWorkspaceId: workspace.parentWorkspaceId ?? null,
        });
      }
      rows.sort((left, right) =>
        (left.title || left.name).localeCompare(right.title || right.name),
      );
      return rows;
    },
    [serverId, projectId],
  );
  return useStoreWithEqualityFn(useSessionStore, select, equal);
}

const styles = StyleSheet.create((theme) => ({
  subtitle: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  root: { flex: 1, gap: theme.spacing[2] },
  text: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    padding: theme.spacing[4],
  },
  notice: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
  },
}));
