import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScheduleFormSheet } from "@/components/schedules/schedule-form-sheet";
import { useAggregatedAgents } from "@/hooks/use-aggregated-agents";
import { useSessionStore } from "@/stores/session-store";
import { BotSettingsGroupTitle } from "../bot-settings-pane";
import type { Dot, DotChat } from "../model";
import type { BotPanelActions } from "./connected-bot-panel";
import type { ConversationBotPanel } from "./conversation-slot";
import { ChatListSection } from "./chat-list";
import { ConnectedBotBackups } from "./pane-backups";
import { botChatRows, type BotChatRow } from "./data";
import { CheckInsSection, useCheckIns } from "../check-ins";
import { MorningBriefSection } from "../morning-brief";
import { BotConnectorEvents } from "../connector-events-panel";
import { useEventTriggerSlot } from "../../../events-and-schedules/event-triggers";
import { TrackingSection } from "../tracking";
import { RunFrequencySection } from "./run-frequency-section";
import { useBotRunFrequency } from "./use-bot-run-frequency";

export interface BotPaneSectionsProps extends Pick<
  ConversationBotPanel,
  "dot" | "data" | "chat" | "hostLabel"
> {
  actions: Pick<BotPanelActions, "openActivity" | "openChat" | "deleteChat" | "archiveChat">;
  serverId: string;
  agentId: string;
  /** False while the pane is hidden: nothing is read from the computer then. */
  active: boolean;
  compact: boolean;
}

export type ConnectedBotChatListProps = Pick<
  BotPaneSectionsProps,
  "dot" | "data" | "chat" | "hostLabel" | "active" | "compact"
> & { actions: Pick<BotPanelActions, "openChat" | "deleteChat" | "archiveChat"> };

/**
 * Every saved chat of one Bot as one flat list. It reads host agent placement only for branch and
 * archive state; opening, archiving and deleting keep their existing owners.
 */
export function ConnectedBotChatList({
  dot,
  data,
  chat,
  hostLabel,
  actions,
  active,
  compact,
}: ConnectedBotChatListProps) {
  const { agents } = useAggregatedAgents({ includeArchived: true, demand: active });
  const agentsByKey = useMemo(
    () => new Map(agents.map((agent) => [`${agent.serverId}:${agent.id}`, agent])),
    [agents],
  );
  const [showArchived, setShowArchived] = useState(false);
  const [locallyArchived, setLocallyArchived] = useState<ReadonlySet<string>>(() => new Set());

  const allRows = useMemo(
    () =>
      botChatRows({
        chats: data.chats,
        dotId: dot.id,
        currentDraftId: chat?.draftId ?? null,
        agentFor: (chatServerId, chatAgentId) => agentsByKey.get(`${chatServerId}:${chatAgentId}`),
        hostLabel,
      }),
    [agentsByKey, chat?.draftId, data.chats, dot.id, hostLabel],
  );
  const archivedCount = useMemo(
    () => allRows.filter((row) => row.archived || locallyArchived.has(row.id)).length,
    [allRows, locallyArchived],
  );
  const rows = useMemo(
    () => allRows.filter((row) => (!row.archived && !locallyArchived.has(row.id)) || showArchived),
    [allRows, locallyArchived, showArchived],
  );

  const open = useCallback(
    (row: BotChatRow) => {
      const target = data.chats.find((entry) => entry.draftId === row.id);
      if (target) actions.openChat(target);
    },
    [actions, data.chats],
  );
  const archive = useCallback(
    (row: BotChatRow) => {
      const target = data.chats.find((entry) => entry.draftId === row.id);
      if (!target || !actions.archiveChat) return;
      void actions
        .archiveChat(target)
        .then((archived) => {
          if (!archived) return undefined;
          setLocallyArchived((current) => new Set(current).add(row.id));
          return undefined;
        })
        .catch(() => undefined);
    },
    [actions, data.chats],
  );
  const remove = useCallback(
    (row: BotChatRow) => {
      const target = data.chats.find((entry) => entry.draftId === row.id);
      if (!target) return;
      actions.deleteChat?.(row.archived ? { ...target, serverId: null, agentId: null } : target);
    },
    [actions, data.chats],
  );
  const toggleArchived = useCallback(() => setShowArchived((current) => !current), []);
  return (
    <ChatListSection
      rows={rows}
      compact={compact}
      showArchived={showArchived}
      archivedCount={archivedCount}
      onToggleArchived={toggleArchived}
      onOpen={open}
      onArchive={archive}
      onDelete={remove}
    />
  );
}

/**
 * The open chat's own controls inside Bot settings: every saved chat as one flat list, plus the
 * run frequency for the chat on screen. The list reads host agent placement only for branch and
 * archive state; opening, archiving and deleting keep their existing owners.
 */
export function ConnectedBotPaneSections({
  dot,
  data,
  chat,
  hostLabel,
  actions,
  serverId,
  agentId,
  active,
  compact,
}: BotPaneSectionsProps) {
  const manageSchedules = useCallback(() => actions.openActivity("schedules"), [actions]);
  const openTasks = useCallback(() => actions.openActivity("responsibilities"), [actions]);

  return (
    <>
      <ConnectedBotChatList
        dot={dot}
        data={data}
        chat={chat}
        hostLabel={hostLabel}
        actions={actions}
        active={active}
        compact={compact}
      />
      {chat ? (
        <ConnectedBotBackups
          key={agentId}
          dot={dot}
          data={data}
          chat={chat}
          hostLabel={hostLabel}
          actions={actions}
          serverId={serverId}
          agentId={agentId}
          active={active}
          compact={compact}
        />
      ) : null}
      {chat && chat.workspaceId ? (
        <RunFrequencyControls
          chat={chat}
          dot={dot}
          data={data}
          serverId={serverId}
          agentId={agentId}
          active={active}
          onManage={manageSchedules}
          onOpenTasks={openTasks}
        />
      ) : null}
    </>
  );
}

/** The heading shows only where the Tracking section itself will render (a host with Trackings, Owner session). */
function TrackingSectionTitle({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const shown = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.features?.botTracking === true &&
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  if (!shown) return null;
  return (
    <BotSettingsGroupTitle>
      {t("botsTracking.title", { defaultValue: "Page Trackings" })}
    </BotSettingsGroupTitle>
  );
}

function RunFrequencyControls({
  chat,
  dot,
  data,
  serverId,
  agentId,
  active,
  onManage,
  onOpenTasks,
}: {
  chat: DotChat;
  dot: Dot;
  data: BotPaneSectionsProps["data"];
  serverId: string;
  agentId: string;
  active: boolean;
  onManage(): void;
  onOpenTasks(): void;
}) {
  const { t } = useTranslation();
  const checkIns = useCheckIns({ serverId, agentId, active, chat, dot });
  const triggerSlot = useEventTriggerSlot({ serverId, agentId, active, chat, dot });
  // One Events area: triggers and connected-service rules are listed and added together.
  const eventTriggers = useMemo(
    () => ({
      form: triggerSlot?.form,
      // oxlint-disable-next-line react-perf/jsx-no-jsx-as-prop -- the slot decides what is shown.
      list: <BotConnectorEvents serverId={serverId} agentId={agentId} triggers={triggerSlot} />,
    }),
    [agentId, serverId, triggerSlot],
  );
  const [formOpen, setFormOpen] = useState(false);
  const task = data.tasks[dot.id] ?? "";
  const needTask = useCallback(() => setFormOpen(true), []);
  const model = useBotRunFrequency({
    serverId,
    agentId,
    active,
    chat,
    dot,
    task,
    onManage,
    onNeedTask: needTask,
  });
  const workspaceId = chat.workspaceId;
  const initialAgentTarget = useMemo(
    () => (workspaceId ? { serverId, workspaceId, agentId, prompt: task } : undefined),
    [agentId, serverId, task, workspaceId],
  );
  const refresh = model.refresh;
  const closeForm = useCallback(() => {
    setFormOpen(false);
    refresh();
  }, [refresh]);
  return (
    <>
      <BotSettingsGroupTitle>{t("Schedule")}</BotSettingsGroupTitle>
      <RunFrequencySection model={model} onManage={onManage} />
      <MorningBriefSection
        data={data}
        serverId={serverId}
        agentId={agentId}
        active={active}
        chat={chat}
        dot={dot}
      />
      <BotSettingsGroupTitle>
        {t("botsCheckIns.title", { defaultValue: "Check-ins" })}
      </BotSettingsGroupTitle>
      <CheckInsSection
        model={checkIns}
        onManage={onManage}
        onOpenTasks={onOpenTasks}
        eventTriggers={eventTriggers}
      />
      <TrackingSectionTitle serverId={serverId} />
      <TrackingSection serverId={serverId} botId={agentId} />
      {formOpen && initialAgentTarget ? (
        <ScheduleFormSheet
          visible
          mode="create"
          serverId={serverId}
          initialAgentTarget={initialAgentTarget}
          allowBotRunOn
          onClose={closeForm}
        />
      ) : null}
    </>
  );
}
