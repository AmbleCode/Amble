import { useCallback, useEffect, useRef, useState } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { randomUUID } from "expo-crypto";
import type {
  EnvironmentConnectTarget,
  EnvironmentScope,
} from "@getpaseo/protocol/workspace-environments";
import { AddRemoteSshHostModal } from "@/hosts/add-host/internal/add-remote-ssh-host-modal";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { RetainedPanel, useRetainedPanelActive } from "@/components/retained-panel";
import { isElectronRuntime } from "@/desktop/host";
import { useHostFeature } from "@/runtime/host-features";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHosts,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";
import { normalizeWorkspaceDescriptor, useSessionStore } from "@/stores/session-store";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import type { HostProfile } from "@/types/host-connection";
import { environmentSshTargetUri, findEnvironmentSavedHost } from "./connection";
import { WorkspaceEnvironmentsPanel } from "./panel";
import { useWorkspaceEnvironmentsHostModels } from "./host-models-provider";

interface ConnectionSelection {
  target: EnvironmentConnectTarget;
  serverId: string;
}

function useEnvironmentHostScope(serverId: string, projectId: string, workspaceId: string) {
  const hosts = useHosts();
  const workspace = useSessionStore((state) =>
    state.sessions[serverId]?.workspaces.get(workspaceId),
  );
  const permissions = useSessionStore((state) => state.sessions[serverId]?.serverInfo?.permissions);
  const scopeValid = Boolean(
    workspace && workspace.projectId === projectId && !workspace.archivingAt,
  );
  const canManage =
    permissions?.includes("daemon.manage") === true && permissions.includes("workspace.write");
  const computer = hosts.find((host) => host.serverId === serverId);
  return {
    hosts,
    scopeValid,
    canManage,
    computerName: computer?.label || serverId,
    projectName: workspace?.projectDisplayName || projectId,
    workspaceName: workspace?.title || workspace?.name || workspaceId,
  };
}

function environmentPanelNotice(
  connected: boolean,
  supported: boolean,
  canManage: boolean,
  scopeValid: boolean,
) {
  if (!connected) return "Computer disconnected. Reconnect to manage the saved environment.";
  if (!supported) return "This computer does not support workspace environment recipes.";
  if (!canManage)
    return "Host management and workspace write access are required to use environment recipes.";
  if (!scopeValid) return "This workspace is unavailable or belongs to another project.";
  return null;
}

function selectionMatchesScope(
  selection: ConnectionSelection | null,
  projectId: string,
  workspaceId: string,
) {
  return (
    selection?.target.scope.projectId === projectId &&
    selection.target.scope.workspaceId === workspaceId
  );
}

export interface HostWorkspaceEnvironmentsPanelProps extends EnvironmentScope {
  serverId: string;
  active?: boolean;
  /** Focuses the existing recipe editor without editing or running a command. */
  editRecipesIntent?: number;
}

interface EnvironmentEditorAdmission {
  active: boolean;
  connected: boolean;
  supported: boolean;
  canManage: boolean;
  scopeValid: boolean;
}
function environmentEditorIntent(
  intent: number | undefined,
  admission: EnvironmentEditorAdmission,
) {
  if (
    admission.active &&
    admission.connected &&
    admission.supported &&
    admission.canManage &&
    admission.scopeValid
  )
    return intent;
  return undefined;
}
function environmentTargetName(hosts: readonly HostProfile[], targetServerId: string) {
  return hosts.find((host) => host.serverId === targetServerId)?.label || targetServerId;
}

/** Reachable workspace-tools composition using the existing client, connection and workspace owners. */
export function HostWorkspaceEnvironmentsPanel({
  serverId,
  projectId,
  workspaceId,
  active = true,
  editRecipesIntent,
}: HostWorkspaceEnvironmentsPanelProps) {
  const inheritedActive = useRetainedPanelActive();
  active = active && inheritedActive;
  const { models } = useWorkspaceEnvironmentsHostModels();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "workspaceEnvironments");
  const { hosts, scopeValid, canManage, computerName, projectName, workspaceName } =
    useEnvironmentHostScope(serverId, projectId, workspaceId);
  const visibleRef = useRef(false);
  visibleRef.current = active && supported && scopeValid && canManage;
  const [sshTarget, setSshTarget] = useState<EnvironmentConnectTarget | null>(null);
  const [selection, setSelection] = useState<ConnectionSelection | null>(null);
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const openingGeneration = useRef(0);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const targetServerId = selection?.serverId ?? "";
  const targetConnected = useHostRuntimeIsConnected(targetServerId);
  const targetClient = useHostRuntimeClient(targetServerId);
  const key = JSON.stringify([serverId, projectId, workspaceId]);
  const originKey = useRef(key);
  originKey.current = key;
  // The provider owns identity and eviction. Read its cache on every revision;
  // memoizing this lookup would retain an evicted model after host removal.
  const model = models.get(serverId, { projectId, workspaceId });

  const isCurrent = useCallback(() => {
    const runtime = getHostRuntimeStore().getSnapshot(serverId);
    const session = useSessionStore.getState().sessions[serverId];
    const currentWorkspace = session?.workspaces.get(workspaceId);
    const currentPermissions = session?.serverInfo?.permissions;
    return (
      originKey.current === key &&
      visibleRef.current &&
      getHostRuntimeStore()
        .getHosts()
        .some((host) => host.serverId === serverId) &&
      isHostRuntimeConnected(runtime) &&
      session?.serverInfo?.features?.workspaceEnvironments === true &&
      currentPermissions?.includes("daemon.manage") === true &&
      currentPermissions.includes("workspace.write") &&
      currentWorkspace?.projectId === projectId &&
      !currentWorkspace.archivingAt
    );
  }, [key, serverId, projectId, workspaceId]);

  const acceptSavedHost = useCallback(
    (target: EnvironmentConnectTarget, profile: HostProfile) => {
      if (!isCurrent()) return;
      setConnectionError(null);
      setSelection({ target, serverId: profile.serverId });
      getHostRuntimeStore().ensureConnected(profile.serverId, { verify: true });
    },
    [isCurrent],
  );

  const openConnection = useCallback(
    (target: EnvironmentConnectTarget) => {
      if (
        !isCurrent() ||
        target.scope.projectId !== projectId ||
        target.scope.workspaceId !== workspaceId
      )
        throw { code: "ENVIRONMENT_DENIED" };
      const currentRuntime = model.getSnapshot().load.snapshot?.runtime;
      if (
        !currentRuntime ||
        currentRuntime.runtimeId !== target.runtimeId ||
        currentRuntime.revision !== target.runtimeRevision
      )
        throw { code: "ENVIRONMENT_CONFLICT" };
      if (target.connection.type === "lyre") {
        const profile = findEnvironmentSavedHost(target, getHostRuntimeStore().getHosts());
        if (!profile) throw { code: "ENVIRONMENT_CONNECTION_FAILED" };
        acceptSavedHost(target, profile);
      } else {
        if (!isElectronRuntime()) {
          setConnectionError(
            "SSH connections require Amble desktop. Open this workspace on a desktop computer.",
          );
          return;
        }
        setSelection(null);
        setConnectionError(null);
        setSshTarget(target); // Existing owner shows the prefilled form; no probe or enrollment here.
      }
    },
    [isCurrent, model, projectId, workspaceId, acceptSavedHost],
  );

  useEffect(() => {
    visibleRef.current = active && supported && scopeValid && canManage;
    if (!visibleRef.current) {
      model.detachPorts();
      model.setAvailability(false, false);
      return;
    }
    model.bindPorts({
      client: {
        request: async (scope, command) => {
          if (!isCurrent()) throw { code: "ENVIRONMENT_DENIED" };
          const currentClient = getHostRuntimeStore().getClient(serverId);
          if (!currentClient) throw { code: "ENVIRONMENT_DISPOSED" };
          return currentClient.workspaceEnvironments(scope, command);
        },
      },
      openConnection,
      operationId: randomUUID,
    });
    model.setAvailability(
      connected && Boolean(client),
      active && supported && scopeValid && canManage,
    );
    return () => {
      visibleRef.current = false;
      model.detachPorts();
      model.setAvailability(false, false);
    };
  }, [
    model,
    client,
    connected,
    active,
    supported,
    scopeValid,
    canManage,
    isCurrent,
    openConnection,
    serverId,
  ]);

  // A modal/target from an older origin never survives selecting another workspace.
  useEffect(() => {
    ++openingGeneration.current;
    setSshTarget(null);
    setSelection(null);
    setConnectionError(null);
    setOpening(false);
    openingRef.current = false;
  }, [key]);

  const closeSsh = useCallback(() => setSshTarget(null), []);
  const sshSaved = useCallback(
    (result: { profile: HostProfile }) => {
      if (!sshTarget || !isCurrent()) return;
      acceptSavedHost(sshTarget, result.profile);
      setSshTarget(null);
    },
    [sshTarget, isCurrent, acceptSavedHost],
  );
  const openRemoteWorkspace = useCallback(async () => {
    const selected = selection;
    if (!selected || !targetClient || !targetConnected || !isCurrent() || openingRef.current)
      return;
    const targetStillCurrent = () => {
      const runtime = getHostRuntimeStore();
      return (
        runtime.getHosts().some((host) => host.serverId === selected.serverId) &&
        isHostRuntimeConnected(runtime.getSnapshot(selected.serverId)) &&
        runtime.getClient(selected.serverId) === targetClient
      );
    };
    if (!targetStillCurrent()) return;
    const generation = ++openingGeneration.current;
    openingRef.current = true;
    setOpening(true);
    setConnectionError(null);
    try {
      const response = await targetClient.createWorkspace({
        source: { kind: "directory", path: selected.target.connection.projectRoot },
        idempotencyKey: `environment-${selected.target.runtimeId}-${selected.target.runtimeRevision}`,
      });
      if (
        !isCurrent() ||
        !targetStillCurrent() ||
        selected !== selectionRef.current ||
        generation !== openingGeneration.current
      )
        return;
      if (response.error || !response.workspace) throw new Error("ENVIRONMENT_CONNECTION_FAILED");
      const remoteWorkspace = normalizeWorkspaceDescriptor(response.workspace);
      useSessionStore.getState().mergeWorkspaces(selected.serverId, [remoteWorkspace]);
      navigateToWorkspace({ serverId: selected.serverId, workspaceId: remoteWorkspace.id });
    } catch {
      if (isCurrent())
        setConnectionError(
          "The environment workspace could not be opened. Check the remote computer and project access, then retry.",
        );
    } finally {
      if (generation === openingGeneration.current) {
        openingRef.current = false;
        if (isCurrent()) setOpening(false);
      }
    }
  }, [selection, targetClient, targetConnected, isCurrent]);

  const targetComputerName = environmentTargetName(hosts, targetServerId);
  const targetIsCurrentScope = selectionMatchesScope(selection, projectId, workspaceId);
  const notice = environmentPanelNotice(connected, supported, canManage, scopeValid);
  const editorIntent = environmentEditorIntent(editRecipesIntent, {
    active,
    connected,
    supported,
    canManage,
    scopeValid,
  });
  return (
    <RetainedPanel
      active={active}
      style={styles.container}
      testID="host-workspace-environments-panel"
    >
      {notice ? (
        <Text accessibilityRole="alert" style={styles.note}>
          {notice}
        </Text>
      ) : (
        <WorkspaceEnvironmentsPanel
          key={key}
          model={model}
          computerName={computerName}
          projectName={projectName}
          workspaceName={workspaceName}
          editRecipesIntent={editorIntent}
        />
      )}
      {connectionError ? (
        <Text accessibilityRole="alert" style={styles.note}>
          {connectionError}
        </Text>
      ) : null}
      {selection && targetIsCurrentScope && visibleRef.current ? (
        <EnvironmentConnectionSection
          serverId={targetServerId}
          computerName={targetComputerName}
          connected={targetConnected}
          opening={opening}
          openRemoteWorkspace={openRemoteWorkspace}
        />
      ) : null}
      {sshTarget ? (
        <AddRemoteSshHostModal
          key={`${key}:${sshTarget.runtimeId}:${sshTarget.runtimeRevision}`}
          visible={active && connected && supported && canManage && scopeValid}
          initialTargetUri={environmentSshTargetUri(sshTarget)}
          isCurrent={isCurrent}
          onClose={closeSsh}
          onCancel={closeSsh}
          onSaved={sshSaved}
        />
      ) : null}
    </RetainedPanel>
  );
}

function EnvironmentConnectionSection({
  serverId,
  computerName,
  connected,
  opening,
  openRemoteWorkspace,
}: {
  serverId: string;
  computerName: string;
  connected: boolean;
  opening: boolean;
  openRemoteWorkspace(): Promise<void>;
}) {
  const open = useCallback(() => {
    void openRemoteWorkspace();
  }, [openRemoteWorkspace]);
  const retry = useCallback(() => {
    getHostRuntimeStore().ensureConnected(serverId, { verify: true });
  }, [serverId]);
  const openLabel = opening ? "Opening workspace…" : "Open environment workspace";
  return (
    <SettingsSection title="Environment connection">
      <Text style={styles.note}>
        {connected ? `Connected to ${computerName}` : `Connecting to ${computerName}…`}
      </Text>
      {connected ? (
        <Button disabled={opening} onPress={open}>
          {openLabel}
        </Button>
      ) : (
        <Button variant="outline" onPress={retry}>
          Retry connection
        </Button>
      )}
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minWidth: 0, gap: theme.spacing[3] },
  note: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    padding: theme.spacing[3],
  },
}));
