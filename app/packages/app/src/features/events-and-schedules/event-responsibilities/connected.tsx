import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useSessionStore } from "@/stores/session-store";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { buildDraftStoreKey, generateDraftId } from "@/stores/draft-keys";
import { EventResponsibilityPanel } from "./panel";
import { buildRepairContext } from "./recovery";
import { EventWorkflowPanel } from "@/features/events-and-schedules/event-workflows";
import type {
  EventResponsibilityScope,
  EventResponsibilitySnapshot,
  EventWorkflowAction,
} from "@getpaseo/protocol/event-responsibilities";
export type {
  EventResponsibilityScope,
  EventResponsibilitySnapshot,
} from "@getpaseo/protocol/event-responsibilities";

export interface EventResponsibilityRpcClient {
  eventResponsibilitySnapshot(
    scope: EventResponsibilityScope,
  ): Promise<EventResponsibilitySnapshot>;
  eventResponsibilitySetEnabled(
    input: EventResponsibilityScope & { enabled: boolean },
  ): Promise<EventResponsibilitySnapshot>;
  eventResponsibilityClaim(
    input: EventResponsibilityScope & { proposalId: string },
  ): Promise<{ proposalId: string; workspaceId: string; prompt: string }>;
}
interface ConnectionProps {
  serverId: string;
  workspaceId: string;
  scriptName: string;
  executionId?: string;
}
export function EventResponsibilityDisclosure({
  children,
  ...props
}: ConnectionProps & {
  children?: (disclosure: { expanded: boolean; toggle(): void; content: ReactNode }) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const [opened, setOpened] = useState(false);
  const toggle = useCallback(() => {
    setOpened(true);
    setExpanded((value) => !value);
  }, []);
  const content = opened ? (
    <View style={expanded ? undefined : styles.hidden}>
      <ConnectedResponsibility
        key={JSON.stringify([props.serverId, props.workspaceId, props.scriptName])}
        {...props}
        visible={expanded}
      />
    </View>
  ) : null;
  if (children) return children({ expanded, toggle, content });
  return (
    <View>
      <Button
        variant="ghost"
        accessibilityLabel={`Failure responsibility for ${props.scriptName}`}
        onPress={toggle}
      >
        Failure responsibility
      </Button>
      {content}
    </View>
  );
}
function ConnectedResponsibility({
  serverId,
  workspaceId,
  scriptName,
  executionId,
  visible,
}: ConnectionProps & { visible: boolean }) {
  const rawClient = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const connected = useHostRuntimeIsConnected(serverId);
  const workspace = useSessionStore((state) =>
    state.sessions[serverId]?.workspaces?.get(workspaceId),
  );
  const capable = useSessionStore((state) => {
    const features = state.sessions[serverId]?.serverInfo?.features;
    return (
      features && "eventResponsibilities" in features && features.eventResponsibilities === true
    );
  });
  const client = capable && connected ? rawClient : null;
  const projectId = workspace?.projectId;
  const workflowCapable = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.eventWorkflows === true,
  );
  const agents = useSessionStore((state) => state.sessions[serverId]?.agents);
  const [snapshot, setSnapshot] = useState<EventResponsibilitySnapshot | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [uncertainIds, setUncertainIds] = useState<ReadonlySet<string>>(new Set());
  const request = useRef({ active: false });
  const matches = useCallback(
    (value: EventResponsibilitySnapshot) =>
      value.scope.projectId === projectId &&
      value.scope.workspaceId === workspaceId &&
      value.scope.scriptName === scriptName &&
      value.monitoring === "connected_session",
    [projectId, workspaceId, scriptName],
  );
  useEffect(() => {
    const generation = { active: true };
    request.current = generation;
    setLoadError(false);
    if (visible && client && projectId)
      void client
        .eventResponsibilitySnapshot({ projectId, workspaceId, scriptName })
        .then((value) => {
          if (generation.active && request.current === generation) {
            if (matches(value)) setSnapshot(value);
            else setLoadError(true);
          }
          return undefined;
        })
        .catch(() => {
          if (generation.active && request.current === generation) setLoadError(true);
        });
    return () => {
      generation.active = false;
    };
  }, [client, projectId, workspaceId, scriptName, executionId, matches, visible]);
  const workflowAction = useCallback(
    async (action: EventWorkflowAction) => {
      if (!client || !projectId) throw new Error("event_workflow_unavailable");
      const generation = request.current;
      const value = await client.eventResponsibilityWorkflow(
        { projectId, workspaceId, scriptName },
        action,
      );
      if (!generation.active || generation !== request.current || !matches(value))
        throw new Error("event_workflow_denied");
      setSnapshot(value);
    },
    [client, projectId, workspaceId, scriptName, matches],
  );
  const refreshWorkflow = useCallback(async () => {
    if (!client || !projectId) throw new Error("event_workflow_unavailable");
    const generation = request.current;
    const value = await client.eventResponsibilitySnapshot({ projectId, workspaceId, scriptName });
    if (!generation.active || generation !== request.current || !matches(value))
      throw new Error("event_workflow_denied");
    setSnapshot(value);
  }, [client, projectId, workspaceId, scriptName, matches]);
  const openWorkflowTask = useCallback(
    async (agentId: string) => {
      const generation = request.current;
      const { useWorkspaceLayoutStore } = await import("@/stores/workspace-layout-store");
      if (!generation.active || generation !== request.current)
        throw new Error("event_workflow_denied");
      const key = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
      if (!key || !snapshot?.workflow?.results.some((result) => result.agentId === agentId))
        throw new Error("event_workflow_denied");
      useWorkspaceLayoutStore
        .getState()
        .openTab({ workspaceKey: key, target: { kind: "agent", agentId }, intent: "new" });
    },
    [serverId, workspaceId, snapshot],
  );
  const enable = useCallback(
    async (enabled: boolean) => {
      if (!client || !projectId) throw new Error("event_responsibility_unavailable");
      const generation = request.current;
      const value = await client.eventResponsibilitySetEnabled({
        projectId,
        workspaceId,
        scriptName,
        enabled,
      });
      if (!generation.active || generation !== request.current || !matches(value))
        throw new Error("event_responsibility_scope_changed");
      setSnapshot(value);
    },
    [client, projectId, workspaceId, scriptName, matches],
  );
  const prepare = useCallback(
    async (proposalId: string) => {
      if (!client || !projectId) throw new Error("event_responsibility_unavailable");
      const generation = request.current;
      let claim;
      try {
        claim = await client.eventResponsibilityClaim({
          projectId,
          workspaceId,
          scriptName,
          proposalId,
        });
      } catch (error) {
        if (generation.active && generation === request.current)
          setUncertainIds((ids) => new Set([...ids, proposalId]));
        throw error;
      }
      if (
        !generation.active ||
        generation !== request.current ||
        claim.workspaceId !== workspaceId ||
        claim.proposalId !== proposalId
      )
        throw new Error("event_responsibility_scope_changed");
      const key = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
      if (!key) throw new Error("event_responsibility_scope_changed");
      const [{ useDraftStore }, { useWorkspaceLayoutStore }] = await Promise.all([
        import("@/stores/draft-store"),
        import("@/stores/workspace-layout-store"),
      ]);
      if (!generation.active || generation !== request.current)
        throw new Error("event_responsibility_scope_changed");
      const draftId = generateDraftId();
      useDraftStore.getState().saveDraftInput({
        draftKey: buildDraftStoreKey({ serverId, agentId: "", draftId }),
        draft: { text: claim.prompt, attachments: [] },
      });
      useWorkspaceLayoutStore
        .getState()
        .openTab({ workspaceKey: key, target: { kind: "draft", draftId }, intent: "new" });
      setSnapshot((current) =>
        current
          ? {
              ...current,
              proposals: current.proposals.map((item) =>
                item.id === proposalId ? { ...item, state: "handed_off" } : item,
              ),
            }
          : current,
      );
    },
    [client, projectId, serverId, workspaceId, scriptName],
  );
  const copy = useCallback(
    async (proposalId: string) => {
      if (!client || !projectId) throw new Error("event_responsibility_unavailable");
      const generation = request.current;
      const latest = await client.eventResponsibilitySnapshot({
        projectId,
        workspaceId,
        scriptName,
      });
      if (!generation.active || generation !== request.current || !matches(latest))
        throw new Error("event_responsibility_scope_changed");
      const proposal = latest.proposals.find((item) => item.id === proposalId);
      if (!proposal) throw new Error("event_responsibility_unknown");
      const Clipboard = await import("expo-clipboard");
      if (!generation.active || generation !== request.current)
        throw new Error("event_responsibility_scope_changed");
      await Clipboard.setStringAsync(buildRepairContext(proposal));
    },
    [client, projectId, workspaceId, scriptName, matches],
  );
  if (!client || !projectId || loadError)
    return (
      <Text accessibilityRole="alert" style={styles.notice}>
        {connected
          ? "Failure responsibility unavailable for this connection or script."
          : "Disconnected. Monitoring has stopped. Reconnect and reopen this control."}
      </Text>
    );
  if (!snapshot || !matches(snapshot))
    return <Text style={styles.notice}>Loading failure responsibility…</Text>;
  return (
    <View>
      {snapshot.workflowUnavailable && (
        <Text accessibilityRole="alert" style={styles.notice}>
          Reviewed workflows are unavailable. Manual repair drafts and recovery context remain
          available; check existing conversations before starting a repair.
        </Text>
      )}
      {workflowCapable && snapshot.workflow && (
        <EventWorkflowPanel
          key={JSON.stringify([serverId, projectId, workspaceId, scriptName])}
          snapshot={snapshot.workflow}
          scopeLabel={workflowScopeLabel(workspace, workspaceId, scriptName)}
          conversations={Array.from(agents?.values() ?? [])
            .filter(
              (agent) => agent.workspaceId === workspaceId && !agent.archivedAt && agent.model,
            )
            .map((agent) => ({
              id: agent.id,
              title: agent.title ?? "Conversation",
              provider: agent.provider,
              model: agent.model!,
            }))}
          onAction={workflowAction}
          onOpen={openWorkflowTask}
          onRefresh={refreshWorkflow}
        />
      )}
      <EventResponsibilityPanel
        scopeKey={JSON.stringify([serverId, projectId, workspaceId, scriptName])}
        projectLabel={workspace?.projectDisplayName ?? "Selected project"}
        scriptLabel={scriptName}
        enabled={snapshot.enabled}
        availability={snapshot.availability}
        proposals={snapshot.proposals.map((item) =>
          Object.assign({}, item, {
            uncertain: uncertainIds.has(item.id),
            workflowClaimed: snapshot.workflow?.results.some(
              (result) => result.proposalId === item.id,
            ),
          }),
        )}
        onEnabled={enable}
        onStart={prepare}
        onCopy={copy}
        reviewDraft
        workflowEnabled={snapshot.workflow?.enabled}
      />
    </View>
  );
}
function workflowScopeLabel(
  workspace: { projectDisplayName?: string; name?: string } | undefined,
  workspaceId: string,
  scriptName: string,
) {
  return `Project: ${workspace?.projectDisplayName ?? "Selected project"} · Workspace: ${workspace?.name ?? workspaceId} · Script: ${scriptName}`;
}
const styles = StyleSheet.create((theme) => ({
  hidden: { display: "none" },
  notice: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    padding: theme.spacing[2],
  },
}));
