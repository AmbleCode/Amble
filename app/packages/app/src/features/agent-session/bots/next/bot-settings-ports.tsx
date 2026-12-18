// The ports Amble's long Bot settings form needs, for the Bot panel. Each one is the
// owner Bot settings need: the device Bots store, the guarded page actions
// (Space grants and Bot removal), chat archive and delete, the model picker and profiles, and the
// Bot's computer settings. Nothing here decides access; the computers still do.
import { router } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { useAgentProfiles } from "@/agent-profiles";
import { generateDraftId } from "@/stores/draft-keys";
import { confirmDialog } from "@/utils/confirm-dialog";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { moveBotToComputer } from "../actions";
import { ConnectedBotPaneSections, conversationBotPanel } from "../bot-dock";
import { currentChat, taskListChat } from "../bot-dock/data";
import { archiveBotsChat } from "../chat-archive";
import { deleteBotsChat } from "../chat-deletion";
import { removeChatLinks } from "../composer-draft";
import { BotComputerSettingsHost } from "../computer/settings-host";
import { dotsRepository as repository } from "../device-store";
import type { BotsCompanionView } from "../computer/companion-view";
import type { BotSettingsTools, DotsWorkspaceActions } from "../dot-home";
import type { BotsModelBinding, Dot, DotChat, DotsData } from "../model";
import { selectBotsModel } from "../model-selection";
import { BotsModelPicker } from "../model-picker";
import { flushBotsPageBeforeLeaving } from "../page-sync";
import { framePageActions } from "./bot-removal";

export interface FrameSettingsHost {
  serverId: string;
  label: string;
  /** Online now; absent counts as not. */
  available?: boolean;
}

export interface FrameBotSettingsInput {
  data: DotsData;
  dot: Dot;
  /** The computers this device knows, as New Bot lists them. */
  hosts: readonly FrameSettingsHost[];
  /** The chat shown beside the panel, if any. */
  shownDraftId: string | null;
  /** False while the panel is hidden: nothing is read from the computer then. */
  active: boolean;
  compact: boolean;
  notify(message: string): void;
  /** Shows `chat` in the Bot's chat place. */
  openChat(chat: DotChat): void;
  /** The chat with `draftId` was archived or deleted: leave it if it is shown. */
  chatGone(dotId: string, draftId: string): void;
  /** Opens the Bot's Memory or Apps place. */
  showUpkeep(place: "memory", botId: string): void;
  /** Opens the routines place for this Bot: its schedules, check-ins, responsibilities and pages. */
  showRoutines(botId: string): void;
  /** Opens one companion view beside the Bot chat instead of navigating to the workspace. */
  openCompanion?(view: BotsCompanionView): void;
}

function client(serverId: string) {
  return getHostRuntimeStore().getClient(serverId);
}

function online(serverId: string): boolean {
  return isHostRuntimeConnected(getHostRuntimeStore().getSnapshot(serverId));
}

async function saveBots(): Promise<void> {
  await repository.flush();
  if (repository.getSnapshot().status !== "saved") throw new Error("DOTS_SAVE_REQUIRED");
}

/** The computer whose models and profiles the form lists: the one chosen here, else the Bot's own. */
function useProfileHost(dot: Dot) {
  const [chosen, setChosen] = useState<{ dotId: string; serverId: string } | null>(null);
  const serverId =
    chosen?.dotId === dot.id
      ? chosen.serverId
      : (dot.modelBinding?.serverId ?? dot.profileBinding?.serverId ?? null);
  const select = useCallback(
    (id: string) => {
      setChosen({ dotId: dot.id, serverId: id });
      // Choosing a computer in the Bot's settings also moves where it runs.
      repository.change((current) => moveBotToComputer(current, dot.id, id, Date.now()));
    },
    [dot.id],
  );
  return { serverId, select };
}

/**
 * Bot settings' actions and tools for `dot`, without the composer, pages and panels,
 * which the frame draws itself.
 */
export function useFrameBotSettings(input: FrameBotSettingsInput): {
  actions: DotsWorkspaceActions;
  tools: BotSettingsTools;
} {
  const { data, dot, hosts, shownDraftId, active, compact, notify, openChat, chatGone } = input;
  const { showUpkeep, showRoutines, openCompanion } = input;
  const profileHost = useProfileHost(dot);
  const { profiles, isSupported: profilesSupported } = useAgentProfiles(profileHost.serverId);
  const modelScope = useRef({ dotId: dot.id, serverId: profileHost.serverId });
  modelScope.current = { dotId: dot.id, serverId: profileHost.serverId };
  const changeModel = useCallback((dotId: string, binding: BotsModelBinding | null) => {
    // A late pick for another Bot or another computer is not this form's choice.
    if (
      modelScope.current.dotId !== dotId ||
      (binding && modelScope.current.serverId !== binding.serverId)
    )
      return;
    repository.change((current) => selectBotsModel(current, dotId, binding));
  }, []);
  const pageActions = useMemo(() => framePageActions(notify), [notify]);
  const knownHosts = useMemo(
    () => hosts.map((host) => ({ ...host, available: host.available === true })),
    [hosts],
  );
  const deleteChat = useCallback(
    async (chat: DotChat) => {
      await deleteBotsChat(chat, {
        confirm: confirmDialog,
        client,
        online,
        remove: (draftId) =>
          repository.change((current) =>
            removeChatLinks(current, (row) => row.draftId === draftId),
          ),
        close: chatGone,
        say: notify,
      });
    },
    [chatGone, notify],
  );
  const archiveChat = useCallback(
    (chat: DotChat) =>
      archiveBotsChat(chat, {
        confirm: confirmDialog,
        client,
        online,
        markArchived: (draftId) =>
          repository.change((current) => ({
            ...current,
            chats: current.chats.map((row) =>
              row.draftId === draftId ? { ...row, archivedAt: Date.now() } : row,
            ),
          })),
        close: chatGone,
        say: notify,
      }),
    [chatGone, notify],
  );
  const actions = useMemo<DotsWorkspaceActions>(
    () => ({
      ...pageActions,
      change: repository.change,
      createId: generateDraftId,
      confirm: confirmDialog,
      policyReady: true,
      // The composer is the chat's own; the form never prepares or draws one.
      prepareChat: () => undefined,
      renderComposer: () => null,
      deleteChat,
      archiveChat,
      openChat,
      hosts: knownHosts,
      profileHostId: profileHost.serverId,
      selectProfileHost: profileHost.select,
      renderModelPicker: (target) => (
        <BotsModelPicker dot={target} serverId={profileHost.serverId} onChange={changeModel} />
      ),
      profiles:
        profilesSupported && profiles && profileHost.serverId
          ? profiles.map((profile) => ({
              serverId: profileHost.serverId!,
              id: profile.id,
              name: profile.name,
            }))
          : [],
      profileStatus:
        profileHost.serverId && (!profilesSupported || profiles === null)
          ? "Profiles are unavailable until this computer connects and supports Amble profiles."
          : undefined,
      save: () => void repository.flush(),
    }),
    [
      archiveChat,
      changeModel,
      deleteChat,
      knownHosts,
      openChat,
      pageActions,
      profileHost.select,
      profileHost.serverId,
      profiles,
      profilesSupported,
    ],
  );
  const leaveToRoute = useCallback(
    async (destination: Parameters<typeof router.push>[0]) => {
      const saved = await flushBotsPageBeforeLeaving({
        flush: repository.flush,
        getSnapshot: repository.getSnapshot,
        isCurrent: () => true,
      });
      if (!saved) {
        notify("Couldn't save your Bots changes yet. Your drafts are kept. Try again in a moment.");
        return;
      }
      router.push(destination);
    },
    [notify],
  );
  const tools = useMemo<BotSettingsTools>(
    () => ({
      renderComputer: ({ close, section }) => (
        <BotComputerSettingsHost
          dot={dot}
          chat={currentChat(data.chats, dot.id, shownDraftId)}
          data={data}
          saveBots={saveBots}
          leaveToRoute={leaveToRoute}
          close={close}
          section={section}
          onOpenCompanion={openCompanion}
        />
      ),
      renderConnected: ({ openSettings, active: settingsActive }) => {
        // An unsent chat has no computer yet: the Bot's chat list still comes from a sent one.
        const chat = taskListChat(data.chats, dot.id, shownDraftId);
        if (!chat?.serverId || !chat.agentId) return null;
        const panel = conversationBotPanel({
          dot,
          data,
          chat,
          hosts,
          fallbackHostLabel: "Saved computer",
          editDot: (_id, group) => {
            if (group) openSettings(group);
          },
          // Schedules and responsibilities are rows of the routines place; memories and research
          // are the Memory place, and connections are the Bot's row in Settings > Bots.
          openPanel: (kind, dotId) => {
            if (kind === "schedules" || kind === "responsibilities") showRoutines(dotId);
            else if (kind === "connections")
              leaveToRoute(`/settings/bots?bot=${encodeURIComponent(dotId)}`);
            else showUpkeep("memory", dotId);
          },
          openChat,
          deleteChat,
          archiveChat,
        });
        return (
          <ConnectedBotPaneSections
            key={chat.draftId}
            dot={dot}
            data={data}
            chat={chat}
            hostLabel={panel.hostLabel}
            actions={panel.actions}
            serverId={chat.serverId}
            agentId={chat.agentId}
            active={active && settingsActive}
            compact={compact}
          />
        );
      },
    }),
    [
      active,
      archiveChat,
      compact,
      data,
      deleteChat,
      dot,
      hosts,
      leaveToRoute,
      openChat,
      openCompanion,
      showRoutines,
      showUpkeep,
      shownDraftId,
    ],
  );
  return { actions, tools };
}
