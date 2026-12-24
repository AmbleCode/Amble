import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { randomUUID } from "expo-crypto";
import type { CloudComputer } from "@getpaseo/protocol/cloud-workspaces";
import type { CloudCheckpointHostRequest } from "@getpaseo/protocol/cloud-workspace-checkpoints";
import { CloudCheckpointSessionResultSchema } from "@getpaseo/protocol/messages";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getAccountSessionGeneration } from "@/features/account-billing/account/session/index";
import { useHostFeature } from "@/runtime/host-features";
import {
  useHosts,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHostRuntimeConnectionStatuses,
} from "@/runtime/host-runtime";
import { useWorkspace, useWorkspaceStructure } from "@/stores/session-store-hooks";
import { hostDisplayName } from "@/types/host-connection";
import { settingsStyles } from "@/styles/settings";
import { createCloudCheckpointClient, type CloudCheckpointClient } from "./checkpoint-client";
import { CloudCheckpointControls } from "./checkpoint-controls";
import type { CloudWorkspacesClient } from "./client";

interface SourceChoice {
  key: string;
  serverId: string;
  workspaceId: string;
  projectId: string;
  label: string;
}

function sourceChoiceKey(value: SourceChoice): string {
  return value.key;
}

function sourceChoices(
  structure: ReturnType<typeof useWorkspaceStructure>,
  hosts: ReturnType<typeof useHosts>,
  statuses: ReturnType<typeof useHostRuntimeConnectionStatuses>,
) {
  const choices = new Map<
    string,
    { id: string; value: SourceChoice; label: string; description: string }
  >();
  for (const project of structure.projects) {
    for (const placement of project.hosts) {
      if (statuses.get(placement.serverId) !== "online") continue;
      const host = hosts.find((item) => item.serverId === placement.serverId);
      if (!host) continue;
      const prefix = `${placement.serverId}:`;
      for (const key of project.workspaceKeys) {
        if (!key.startsWith(prefix)) continue;
        const workspaceId = key.slice(prefix.length);
        const value = {
          key,
          serverId: placement.serverId,
          workspaceId,
          projectId: placement.projectId,
          label: `${hostDisplayName(host)} · ${project.projectName}`,
        };
        choices.set(key, {
          id: key,
          value,
          label: value.label,
          description: `Workspace ${workspaceId}`,
        });
      }
    }
  }
  return Array.from(choices.values());
}

/** Source selection uses the existing workspace directory, never a caller-supplied path. */
export function CloudTransferChooser({
  computer,
  client,
  onChanged,
}: {
  computer: CloudComputer;
  client: CloudWorkspacesClient;
  onChanged?(): void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const hosts = useHosts();
  const hostIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const statuses = useHostRuntimeConnectionStatuses(hostIds);
  const structure = useWorkspaceStructure(hostIds);
  const [source, setSource] = useState<SourceChoice | null>(null);
  const choices = useMemo(
    () => sourceChoices(structure, hosts, statuses),
    [structure, hosts, statuses],
  );
  return (
    <View style={styles.form}>
      <SelectField<SourceChoice>
        label="Source workspace"
        size={size}
        value={source}
        selectedDisplay={source}
        options={choices}
        getValueKey={sourceChoiceKey}
        onChange={setSource}
        placeholder="Choose a connected workspace"
        emptyText="No connected workspaces available"
        searchable
        triggerTestID={`cloud-transfer-source-${computer.id}`}
      />
      {source ? (
        <CloudSourceTransfer
          key={JSON.stringify([source.serverId, source.workspaceId, computer.id])}
          computer={computer}
          client={client}
          source={source}
          onChanged={onChanged}
        />
      ) : (
        <Text style={settingsStyles.rowHint}>
          Connect the source computer in Projects to transfer local work. Cloud computer management
          remains available independently
        </Text>
      )}
    </View>
  );
}

function CloudSourceTransfer({
  computer,
  client,
  source,
  onChanged,
}: {
  computer: CloudComputer;
  client: CloudWorkspacesClient;
  source: SourceChoice;
  onChanged?(): void;
}) {
  const sourceClient = useHostRuntimeClient(source.serverId);
  const connected = useHostRuntimeIsConnected(source.serverId);
  const supported = useHostFeature(source.serverId, "cloudCheckpoints");
  const workspace = useWorkspace(source.serverId, source.workspaceId);
  const [authority, setAuthority] = useState({ sourceClient, revision: 0 });
  const [openedProjectId, setOpenedProjectId] = useState(workspace?.projectId ?? null);
  if (!openedProjectId && workspace) setOpenedProjectId(workspace.projectId);
  if (authority.sourceClient !== sourceClient)
    setAuthority({ sourceClient, revision: authority.revision + 1 });
  if (!connected || !sourceClient)
    return (
      <Text style={settingsStyles.rowHint}>
        {source.label} is offline. Reconnect it to transfer local work
      </Text>
    );
  if (
    !supported ||
    !("cloudCheckpoint" in sourceClient) ||
    typeof sourceClient.cloudCheckpoint !== "function"
  )
    return (
      <Text style={settingsStyles.rowHint}>
        Checkpoint transfer is unavailable on this source computer (CLOUD_CHECKPOINT_UNAVAILABLE)
      </Text>
    );
  if (workspace && !workspace.projectId)
    return (
      <Text style={settingsStyles.rowHint}>
        Only project workspaces can be transferred (CLOUD_CHECKPOINT_SCOPE_CHANGED)
      </Text>
    );
  if (!workspace?.projectId || (openedProjectId && workspace.projectId !== openedProjectId))
    return (
      <Text style={settingsStyles.rowHint}>
        The source workspace changed. Select it again (CLOUD_CHECKPOINT_SCOPE_CHANGED)
      </Text>
    );
  return (
    <MemoizedBoundSource
      key={authority.revision}
      computer={computer}
      client={client}
      source={source}
      projectId={workspace.projectId}
      sourceLabel={`${source.label} · ${workspace.name}`}
      sourceClient={sourceClient}
      onChanged={onChanged}
    />
  );
}

/** Only mounted after the existing connection, capability and workspace guards. */
function MemoizedBoundSource({
  computer,
  client,
  source,
  projectId,
  sourceLabel,
  sourceClient,
  onChanged,
}: {
  computer: CloudComputer;
  client: CloudWorkspacesClient;
  source: SourceChoice;
  projectId: string;
  sourceLabel: string;
  sourceClient: NonNullable<ReturnType<typeof useHostRuntimeClient>>;
  onChanged?(): void;
}) {
  const boundSource = useMemo(() => ({ ...source, projectId }), [source, projectId]);
  const checkpointRequest = sourceClient.cloudCheckpoint as (
    input: CloudCheckpointHostRequest,
  ) => Promise<unknown>;
  const request = useCallback(
    async (input: CloudCheckpointHostRequest) => {
      const reply = CloudCheckpointSessionResultSchema.parse(
        await checkpointRequest.call(sourceClient, input),
      );
      if (reply.action !== input.action) throw new Error("CLOUD_CHECKPOINT_SCOPE_CHANGED");
      return reply.data;
    },
    [sourceClient, checkpointRequest],
  );
  return (
    <BoundSource
      computer={computer}
      client={client}
      source={boundSource}
      sourceLabel={sourceLabel}
      request={request}
      onChanged={onChanged}
    />
  );
}

function BoundSource({
  computer,
  client,
  source,
  sourceLabel,
  request,
  onChanged,
}: {
  computer: CloudComputer;
  client: CloudWorkspacesClient;
  source: SourceChoice;
  sourceLabel: string;
  request(input: CloudCheckpointHostRequest): Promise<unknown>;
  onChanged?(): void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const projectSync = useHostFeature(source.serverId, "cloudProjectSync");
  const [checkpointClient, setCheckpointClient] = useState<CloudCheckpointClient | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const acting = useRef(false);
  const lifetime = useRef(0);
  const retireLifetime = useCallback(() => {
    lifetime.current++;
  }, []);
  useEffect(() => {
    retireLifetime();
    return retireLifetime;
  }, [retireLifetime]);
  const bind = useCallback(async () => {
    if (acting.current) return;
    acting.current = true;
    const generation = lifetime.current;
    const account = getAccountSessionGeneration();
    setPending(true);
    setFailed(false);
    const current = () =>
      generation === lifetime.current && account === getAccountSessionGeneration();
    try {
      const binding = await client.request({
        action: "checkpoint-binding",
        id: computer.id,
        requestId: randomUUID(),
        input: {
          sourceHostId: source.serverId,
          localWorkspaceId: source.workspaceId,
          localProjectId: source.projectId,
        },
      });
      if (!current()) return;
      if (Date.parse(binding.expiresAt) <= Date.now()) throw new Error("expired");
      // The private capability is consumed immediately by the authenticated host
      // port; it never becomes React state, visible text, a URL or saved data.
      const scoped = createCloudCheckpointClient({
        scope: {
          workspaceId: source.workspaceId,
          projectId: source.projectId,
          cloudComputerId: computer.id,
        },
        request,
      });
      await scoped.request({
        action: "bind",
        workspaceId: source.workspaceId,
        cloudComputerId: computer.id,
        input: { bindingToken: binding.bindingToken },
      });
      if (!current()) return;
      setCheckpointClient(scoped);
    } catch {
      if (current()) setFailed(true);
    } finally {
      acting.current = false;
      if (current()) setPending(false);
    }
  }, [client, computer.id, source.serverId, source.workspaceId, source.projectId, request]);
  const authorize = useCallback(() => {
    void bind();
  }, [bind]);
  const waitForImport = useCallback(
    async (revision: string) => {
      const next = await client.request({ action: "get", id: computer.id });
      return next.status === "running" &&
        next.connectionReady &&
        next.lastCheckpoint?.revision === revision
        ? (next.lastImportedCheckpoint?.revision ?? null)
        : null;
    },
    [client, computer.id],
  );
  return (
    <View style={styles.form}>
      <Text style={settingsStyles.rowHint}>Source: {sourceLabel}</Text>
      <Text style={settingsStyles.rowHint}>Cloud destination: {computer.name}</Text>
      {checkpointClient ? (
        <CloudCheckpointControls
          client={checkpointClient}
          sourceLabel={sourceLabel}
          cloudLabel={computer.name}
          latestCloudRevision={computer.lastCheckpoint?.revision}
          importedRevision={computer.lastImportedCheckpoint?.revision ?? null}
          waitForImport={waitForImport}
          onTransferred={onChanged}
          projectSync={projectSync}
        />
      ) : (
        <>
          <Button size={size} variant="outline" disabled={pending} onPress={authorize}>
            {pending ? "Authorizing transfer..." : "Authorize checkpoint transfer"}
          </Button>
          {failed ? (
            <Text accessibilityRole="alert" style={settingsStyles.rowError}>
              Unable to authorize this workspace transfer. Check account access and source computer
              support (CLOUD_CHECKPOINT_UNAVAILABLE)
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({ form: { width: "100%", gap: theme.spacing[3] } }));
