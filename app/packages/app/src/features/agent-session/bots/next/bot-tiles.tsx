// What Bots adds to each Bot tile the shared Bots list draws: its status line and dot
// (`bot-status.ts`), and the roster menu Amble's list already has (right click and More), with
// Pin and Hide kept on this device. Every action calls an owner that already exists.
import { useQueryClient } from "@tanstack/react-query";
import { useFetchQuery } from "@/data/query";
import { useCallback, useMemo, type ReactNode } from "react";
import { useBotsStrings } from "../kit/strings";
import { useShallow } from "zustand/react/shallow";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { dotsRepository as repository } from "../device-store";
import { BotTileDetails, type BotTileDetail } from "../kit/components/bot-tile";
import type { DotChat, DotsData } from "../model";
import { FactsText } from "../bots-overview/roster-parts";
import type { BotRowFacts } from "../bots-overview/row-facts-model";
import { useBotRowFacts } from "../bots-overview/use-row-facts";
import { ChordsBotBadges } from "../extensions/index";
import { BotRosterRow, useBotRosterActions, type BotRosterActions } from "../roster-menu";
import { loadAttention } from "../seams/api/attention";
import { hideBot, pinBot, unpinBot } from "../seams/api/bots";
import { KINDS } from "../seams/live";
import { ORGANIZATION_ID } from "../seams/principal";
import { queries } from "../seams/queries";
import { assignProjectBot } from "../actions";
import { deleteBotLikeSettings } from "./bot-removal";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { botIsOffline, botStatusOf, type BotWaiting } from "./bot-status";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { botsWorkspaceTarget } from "../model";

/** The agents with a turn running right now, as `serverId:agentId`, from every loaded host. */
function useRunningAgents(): ReadonlySet<string> {
  const running = useSessionStore(
    useShallow((state) =>
      Object.entries(state.sessions).flatMap(([serverId, session]) =>
        [...session.agents.values()]
          .filter((agent) => agent.status === "running")
          .map((agent) => `${serverId}:${agent.id}`),
      ),
    ),
  );
  return useMemo(() => new Set(running), [running]);
}

/** What waits on the person, per Bot, from the host's Needs you. */
function useWaiting(enabled: boolean): ReadonlyMap<string, BotWaiting> {
  const { data } = useFetchQuery({
    dataShape: "list",
    staleTimeMs: 0,
    queryKey: [...KINDS.needsYou, "by-bot"],
    queryFn: loadAttention,
    enabled,
  });
  return useMemo(
    () =>
      new Map(
        (enabled ? (data ?? []) : []).map((row) => [
          row.botId,
          { approvals: row.approvals.length, questions: row.questions.length },
        ]),
      ),
    [data, enabled],
  );
}

/** The project's name is already the heading the Bot is listed under, so the line leaves it out. */
function rowFacts(facts: BotRowFacts | undefined): BotRowFacts | undefined {
  return facts ? { ...facts, project: null } : undefined;
}

function workspaceOf(data: DotsData, botId: string) {
  const dot = data.dots.find((row) => row.id === botId);
  return dot ? botsWorkspaceTarget(data, dot) : null;
}

/** Goes to the workspace of a Bot's chat, when it has one. */
export function viewBotWorkspace(data: DotsData, botId: string): void {
  const target = workspaceOf(data, botId);
  if (!target) return;
  const { serverId, workspaceId, agentId } = target;
  void repository.flush().then(() =>
    navigateToWorkspace({
      serverId,
      workspaceId,
      target: agentId ? { kind: "agent", agentId } : undefined,
      preserveFocusedTab: true,
    }),
  );
}

export function BotTilesProvider({
  data,
  hostId,
  loading = false,
  onOpen,
  onEdit,
  notify,
  children,
}: {
  data: DotsData;
  hostId: string | null;
  /**
   * The host's first list of agents has not arrived yet: no Bot reads as waiting, working or ready,
   * as what it holds from before may be out of date.
   */
  loading?: boolean;
  /** Opens the Bot beside its chat. */
  onOpen(botId: string): void;
  /** Opens where the Bot's settings are edited. */
  onEdit(botId: string): void;
  notify(message: string): void;
  children: ReactNode;
}) {
  const { t } = useBotsStrings();
  const client = useQueryClient();
  const running = useRunningAgents();
  const waiting = useWaiting(Boolean(hostId) && !loading);
  const hosts = useHosts();
  const connections = useHostRuntimeConnectionStatuses(
    useMemo(() => hosts.map((host) => host.serverId), [hosts]),
  );
  const { facts, setSchedulePaused } = useBotRowFacts(data);
  const listed = useFetchQuery({
    dataShape: "list",
    staleTimeMs: 0,
    ...queries.bots(),
    enabled: Boolean(hostId),
  });
  const pinned = useMemo(
    () => new Set((listed.data ?? []).filter((bot) => bot.pinned).map((bot) => bot.id)),
    [listed.data],
  );
  const readBotsAgain = useCallback(
    () => void client.invalidateQueries({ queryKey: KINDS.bots }),
    [client],
  );
  const owners = useMemo(
    () => ({
      change: (update: (current: DotsData) => DotsData) => {
        const changed = repository.change(update);
        readBotsAgain();
        return changed;
      },
      confirm: confirmDialog,
      deleteSpecialist: async (dot: { id: string }) => {
        await deleteBotLikeSettings(dot.id, notify);
        readBotsAgain();
      },
    }),
    [notify, readBotsAgain],
  );
  const roster = useBotRosterActions({ data, owners, selectDot: onOpen, editDot: onEdit });
  const onRoster = useCallback(
    (change: Promise<unknown>, failed: string) =>
      void change.then(readBotsAgain, () => notify(failed)),
    [notify, readBotsAgain],
  );
  const actions = useMemo<BotRosterActions>(
    () => ({
      ...roster,
      hasWorkspace: (id) => workspaceOf(data, id) !== null,
      viewWorkspace: (id) => viewBotWorkspace(data, id),
      isPinned: (id) => pinned.has(id),
      togglePin: (id) =>
        onRoster(
          pinned.has(id) ? unpinBot(ORGANIZATION_ID, id) : pinBot(ORGANIZATION_ID, id),
          "Could not pin this Bot on this device. DOTS_ROSTER_UNSAVED",
        ),
      schedule: (id) => {
        const kind = facts.get(id)?.schedule.kind;
        return kind === "active" || kind === "paused" ? kind : null;
      },
      setSchedulePaused: (id, paused) =>
        onRoster(
          setSchedulePaused(id, paused).then((changed) => {
            if (!changed) throw new Error("DOTS_SCHEDULE_UNSAVED");
            return undefined;
          }),
          "Could not change this Bot's schedule. Nothing changed. DOTS_SCHEDULE_UNSAVED",
        ),
      projects: data.projects,
      assignProject: (id, projectId, assigned) => {
        try {
          owners.change((current) => assignProjectBot(current, projectId, id, assigned));
        } catch {
          notify("Could not change this Bot's projects. Nothing changed. DOTS_PROJECT_UNSAVED");
        }
      },
      hide: (id) =>
        onRoster(
          hideBot(ORGANIZATION_ID, id),
          "Could not hide this Bot on this device. DOTS_ROSTER_UNSAVED",
        ),
    }),
    [data, facts, notify, onRoster, owners, pinned, roster, setSchedulePaused],
  );
  const detailOf = useCallback(
    (botId: string): BotTileDetail | undefined => {
      const dot = data.dots.find((row) => row.id === botId);
      const isRunning = (chat: DotChat) =>
        Boolean(chat.serverId && chat.agentId && running.has(`${chat.serverId}:${chat.agentId}`));
      const status = loading
        ? { line: t("Loading…"), bucket: null }
        : botStatusOf({
            botId,
            name: dot?.name ?? "",
            waiting: waiting.get(botId),
            chats: data.chats,
            running: isRunning,
            offline: !!dot && botIsOffline(data, dot, connections),
          });
      return {
        status: status.line,
        bucket: status.bucket,
        // Badges an installed extension adds to the Bot's row.
        extra: dot ? (
          <>
            <FactsText dotId={botId} facts={rowFacts(facts.get(botId))} />
            <ChordsBotBadges
              dot={dot}
              chats={data.chats.filter((chat) => chat.dotId === botId)}
              location="bot-row"
            />
          </>
        ) : undefined,
        // A Bot this device does not hold yet has no menu: its owners act on the device's copy.
        frame: dot
          ? (tile) => (
              <BotRosterRow dot={dot} actions={actions}>
                {tile}
              </BotRosterRow>
            )
          : undefined,
      };
    },
    [actions, connections, data, facts, loading, running, t, waiting],
  );
  return <BotTileDetails.Provider value={detailOf}>{children}</BotTileDetails.Provider>;
}
