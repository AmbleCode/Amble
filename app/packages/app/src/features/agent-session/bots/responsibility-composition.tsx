import { useTranslation } from "react-i18next";
import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import AsyncStorage from "@/storage/legacy-key-storage";
import { Button } from "@/components/ui/button";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeSnapshot,
  useHosts,
} from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { dotsRepository } from "./device-store";
import type { DotChat } from "./model";
import { requestBotsConnections } from "./host-capabilities";
import { stopExactBotsScheduleRun } from "./amble-workflows";
import {
  BotsResponsibilitiesPanel,
  createResponsibilityDraftStore,
  ResponsibilityNotAdmittedError,
  type ResponsibilityPorts,
  type ResponsibilitySelection,
} from "./responsibilities";
import { styles } from "./styles";

type Runtime = ReturnType<typeof useHostRuntimeSnapshot>;
function conversationScope(
  chat: DotChat | null,
  runtime: Runtime,
  epoch: number,
  modelKey: string,
) {
  return JSON.stringify([
    chat?.draftId,
    chat?.serverId,
    chat?.agentId,
    chat?.workspaceId,
    epoch,
    runtime?.clientGeneration,
    runtime?.connectionEpoch,
    modelKey,
  ]);
}
function hostRemainsCurrent(
  serverId: string,
  client: NonNullable<Runtime>["client"],
  clientGeneration: number | undefined,
  connectionEpoch: number | undefined,
) {
  const host = getHostRuntimeStore();
  const current = host.getSnapshot(serverId);
  return (
    host.getClient(serverId) === client &&
    isHostRuntimeConnected(current) &&
    current?.clientGeneration === clientGeneration &&
    current?.connectionEpoch === connectionEpoch &&
    client?.getLastServerInfoMessage()?.features?.songResponsibilities === true
  );
}
function canonicalTargetRemainsCurrent(target: ResponsibilitySelection) {
  const session = useSessionStore.getState().sessions[target.serverId];
  const canonical =
    session?.agents.get(target.agentId) ?? session?.agentDetails.get(target.agentId);
  return (
    !canonical ||
    (canonical.provider === target.provider &&
      (canonical.model ?? null) === target.model &&
      !canonical.archivedAt &&
      canonical.workspaceId === target.workspaceId)
  );
}
function chatRemainsLinked(chat: DotChat | null, target: ResponsibilitySelection) {
  return dotsRepository
    .getSnapshot()
    .data.chats.some(
      (entry) =>
        entry.draftId === chat?.draftId &&
        entry.dotId === target.dotId &&
        entry.serverId === target.serverId &&
        entry.workspaceId === target.workspaceId &&
        entry.agentId === target.agentId,
    );
}
function inspectionMessage(input: {
  online: boolean;
  supported: boolean;
  ownerSession: boolean;
  version: string | null;
  error: string | null;
  computer: string;
}) {
  const { online, supported, ownerSession, version, error, computer } = input;
  if (!online)
    return `${computer} is offline. Reconnect it to manage this conversation’s responsibilities.`;
  if (!supported && !ownerSession)
    return `This connection to ${computer} is not the owner’s, so tasks can’t be managed here. Connect with the owner’s device to manage tasks. Existing conversations and schedules remain available.`;
  if (!supported)
    return `${computer} is running an older Amble${version ? ` (${version})` : ""} without task support. Quit and relaunch Amble on ${computer} to finish updating it. Existing conversations and schedules remain available.`;
  return error ?? "Inspecting the conversation’s current computer and model…";
}

function canonicalAgentKey(
  state: ReturnType<typeof useSessionStore.getState>,
  serverId: string,
  chat: DotChat | null,
) {
  const session = state.sessions[serverId];
  const agent = chat?.agentId
    ? (session?.agents.get(chat.agentId) ?? session?.agentDetails.get(chat.agentId))
    : null;
  return agent
    ? JSON.stringify([agent.provider, agent.model ?? null, agent.workspaceId, agent.archivedAt])
    : "";
}

function useResponsibilityLabels(chat: DotChat | null, computer: string) {
  const botName = dotsRepository
    .getSnapshot()
    .data.dots?.find((dot) => dot.id === chat?.dotId)?.name;
  const title = chat?.title;
  return useMemo(
    () => ({ computer, conversation: title || "Bots conversation", bot: botName }),
    [computer, title, botName],
  );
}

type InspectableChat = DotChat & { agentId: string; workspaceId: string; serverId: string };

function isInspectableChat(chat: DotChat | null): chat is InspectableChat {
  return !!chat?.agentId && !!chat.workspaceId && !!chat.serverId;
}

function useHostSupportFacts(serverId: string) {
  const version = useSessionStore((state) => state.sessions[serverId]?.serverInfo?.version ?? null);
  const features = useSessionStore((state) => state.sessions[serverId]?.serverInfo?.features);
  return { version, ownerSession: features?.songBotSync === true || features?.songPages === true };
}

/** Canonical agent inspection and transport composition; the panel owns only its form journal. */
export function BotsResponsibilityManagement(props: {
  chat: DotChat | null;
  summary?: boolean;
  onManageTasks?(): void;
  visible: boolean;
  current(): boolean;
  onClose(): void;
  openConversation(chat: DotChat, current: () => boolean): Promise<void>;
  openConnections(chat: DotChat): void;
  openSchedules(chat: DotChat): void;
}) {
  const { chat } = props;
  const draftId = chat?.draftId ?? null;
  const serverId = chat?.serverId ?? "";
  const host = useHosts().find((entry) => entry.serverId === serverId);
  const computerLabel = host ? hostDisplayName(host) : "Saved computer";
  const runtime = useHostRuntimeSnapshot(serverId);
  const client = runtime?.client ?? null;
  const clientGeneration = runtime?.clientGeneration;
  const connectionEpoch = runtime?.connectionEpoch;
  const online = isHostRuntimeConnected(runtime);
  const features = useSessionStore((state) => state.sessions[serverId]?.serverInfo?.features);
  const canonicalKey = useSessionStore((state) => canonicalAgentKey(state, serverId, chat));
  const lifecycle = useRef({ visible: props.visible, chat: draftId, epoch: 0 });
  if (lifecycle.current.visible !== props.visible || lifecycle.current.chat !== draftId)
    lifecycle.current = {
      visible: props.visible,
      chat: draftId,
      epoch: lifecycle.current.epoch + 1,
    };
  const scope = conversationScope(chat, runtime, lifecycle.current.epoch, canonicalKey);
  const latest = useRef(props);
  latest.current = props;
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const [inspection, setInspection] = useState<{
    scope: string;
    target: ResponsibilitySelection;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const supported = features?.songResponsibilities === true;
  const { version, ownerSession } = useHostSupportFacts(serverId);
  useEffect(() => {
    if (!props.visible || !online || !supported || !client || !isInspectableChat(chat)) return;
    let active = true;
    setError(null);
    void client
      .fetchAgent({ agentId: chat.agentId, timeout: 10_000 })
      .then((result) => {
        if (!active || !latest.current.current() || currentScope.current !== scope) return;
        const agent = result?.agent;
        if (
          !agent ||
          agent.id !== chat.agentId ||
          agent.workspaceId !== chat.workspaceId ||
          agent.archivedAt
        )
          throw new Error("SONG_RESPONSIBILITY_TARGET_UNAVAILABLE");
        setInspection({
          scope,
          target: {
            dotId: chat.dotId,
            serverId: chat.serverId!,
            workspaceId: chat.workspaceId!,
            agentId: agent.id,
            provider: agent.provider,
            model: agent.model ?? null,
          },
        });
        return undefined;
      })
      .catch(() => {
        if (active && latest.current.current() && currentScope.current === scope)
          setError(
            "Could not inspect this conversation. Reconnect its computer and reopen Responsibilities. SONG_RESPONSIBILITY_TARGET_UNAVAILABLE",
          );
      });
    return () => {
      active = false;
    };
  }, [scope, props.visible, online, supported, client, chat]);
  const target = inspection?.scope === scope ? inspection.target : null;
  const drafts = useMemo(() => createResponsibilityDraftStore(AsyncStorage), []);
  const ports = useMemo<ResponsibilityPorts>(() => {
    const isCurrent = () => {
      const current = latest.current;
      if (!target || !current.visible || !current.current() || currentScope.current !== scope)
        return false;
      return (
        hostRemainsCurrent(serverId, client, clientGeneration, connectionEpoch) &&
        canonicalTargetRemainsCurrent(target) &&
        chatRemainsLinked(chat, target)
      );
    };
    const assertCurrent = () => {
      if (!isCurrent())
        throw new ResponsibilityNotAdmittedError("SONG_RESPONSIBILITY_TARGET_CHANGED");
    };
    return {
      drafts,
      isCurrent,
      sourceRulesSupported: () =>
        isCurrent() && client?.getLastServerInfoMessage()?.features?.songSourceRules === true,
      authorityKey: () =>
        JSON.stringify([
          scope,
          client?.getLastServerInfoMessage()?.features?.songResponsibilities,
          client?.getLastServerInfoMessage()?.features?.songConnectionsV2,
          client?.getLastServerInfoMessage()?.features?.songSourceRules,
        ]),
      confirm: (input) => confirmDialog({ ...input, destructive: false }),
      execute: async (request) => {
        assertCurrent();
        const result = await client!.songResponsibilities(request);
        if (!isCurrent()) throw new Error("SONG_RESPONSIBILITY_UNKNOWN");
        return result;
      },
      connections: async (request) => {
        assertCurrent();
        const result = await requestBotsConnections(serverId, request);
        if (!isCurrent()) throw new Error("SONG_RESPONSIBILITY_UNKNOWN");
        return result;
      },
      exactStop: async (selection, record) => {
        assertCurrent();
        if (
          !client ||
          selection.agentId !== target?.agentId ||
          selection.serverId !== target.serverId ||
          record.target.agentId !== target.agentId ||
          record.target.workspaceId !== target.workspaceId ||
          record.target.serverId !== target.serverId ||
          !record.scheduleId ||
          record.activeWake?.scheduleId !== record.scheduleId ||
          !record.activeWake.runId
        )
          throw new ResponsibilityNotAdmittedError("SONG_RESPONSIBILITY_TARGET_CHANGED");
        const result = await stopExactBotsScheduleRun({
          target: { ...target, draftId: chat!.draftId },
          scheduleId: record.scheduleId,
          runId: record.activeWake.runId,
          client,
          isCurrent,
          confirm: (input) => confirmDialog(input),
        });
        if (!isCurrent()) throw new Error("SONG_RESPONSIBILITY_STOP_UNKNOWN");
        if (
          result.kind !== "not_requested" &&
          result.kind !== "observed" &&
          result.kind !== "inspected"
        )
          throw new Error("SONG_SCHEDULE_STOP_INSPECTION_REQUIRED");
      },
      openConversation: async () => {
        if (isCurrent() && chat) await latest.current.openConversation(chat, isCurrent);
      },
      openConnections: () => {
        if (isCurrent() && chat) latest.current.openConnections(chat);
      },
      openSchedules: () => {
        if (isCurrent() && chat) latest.current.openSchedules(chat);
      },
    };
  }, [target, scope, serverId, client, drafts, chat, clientGeneration, connectionEpoch]);
  const labels = useResponsibilityLabels(chat, computerLabel);
  if (chat && !target)
    return (
      <ResponsibilityInspectionNotice
        message={inspectionMessage({
          online,
          supported,
          ownerSession,
          version,
          error,
          computer: computerLabel,
        })}
        summary={props.summary}
        onManageTasks={props.onManageTasks}
        onClose={props.onClose}
      />
    );
  return (
    <BotsResponsibilitiesPanel
      target={target}
      labels={labels}
      ports={ports}
      online={online}
      supported={supported}
      sourcesSupported={features?.songConnectionsV2 === true}
      sourceRulesSupported={features?.songSourceRules === true}
      runOnSupported={features?.botRunTarget === true}
      active={props.visible}
      summary={props.summary}
      onManageTasks={props.onManageTasks}
      onClose={props.onClose}
    />
  );
}

function ResponsibilityInspectionNotice({
  message,
  summary,
  onManageTasks,
  onClose,
}: {
  message: string;
  summary?: boolean;
  onManageTasks?(): void;
  onClose(): void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.section}>
      <Text style={styles.muted} accessibilityLiveRegion="polite">
        {message}
      </Text>
      {summary && onManageTasks && (
        <Button size="sm" variant="secondary" onPress={onManageTasks}>
          {t("Manage tasks")}
        </Button>
      )}
      {!summary && (
        <Button variant="ghost" onPress={onClose}>
          {t("Close")}
        </Button>
      )}
    </View>
  );
}
