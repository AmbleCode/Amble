// A project's shared room in the new Bots layout. The chat is the Coordinator's, under the room's
// header, and the project's own pane (settings, what its Bots' check-ins say needs the
// person) sits beside it on a wide window and takes its place on a narrower one. Every part is the
// one the current layout mounts, so opening a room adds nobody to a project and grants nothing.
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ConnectedBotChatList } from "../bot-dock/pane-sections";
import { taskListChat } from "../bot-dock/data";
import { dotsRepository as repository } from "../device-store";
import type { SpecialistSettingsGroup } from "../dot-home";
import { coordinatedProject, projectCoordinatorId } from "../project-board/model";
import { useBotsStrings } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import { type BotsProject, type Dot, type DotChat, type DotsData } from "../model";
import { BotsProjectRoom, ProjectSettingsToggle, ProjectSidebar } from "../project-room";
import { useFrameBotSettings, type FrameBotSettingsInput } from "./bot-settings-ports";
import type { FrameWidth } from "./frame-model";
import { useProjectActions } from "./projects-place";
import { SpacesPlace } from "./spaces-place";

const SNAP_POINTS = ["90%"];

/**
 * Whether the room's pane shows. It starts open where there is room beside the chat and closed
 * where it would cover the chat; what the person chose lasts while they stay with that project.
 */
function useRoomPane(projectId: string | null, size: FrameWidth) {
  const [choice, setChoice] = useState<{ projectId: string; open: boolean } | null>(null);
  const open =
    projectId !== null && (choice?.projectId === projectId ? choice.open : size === "wide");
  const set = useCallback(
    (next: boolean) => {
      if (projectId !== null) setChoice({ projectId, open: next });
    },
    [projectId],
  );
  const close = useCallback(() => set(false), [set]);
  return { open, set, close };
}

/**
 * The shown Bot's room, when it is a project's Coordinator. While the Bot panel (`panel`) holds the
 * place beside the chat, the header's button brings the room's pane back.
 */
export function useFrameRoom({
  data,
  dot,
  size,
  panel,
  uncover,
}: {
  data: DotsData;
  dot: { id: string } | null;
  size: FrameWidth;
  panel: { dotId: string } | null;
  uncover(): void;
}) {
  const project = dot ? coordinatedProject(data, dot.id) : null;
  const covered = dot !== null && panel?.dotId === dot.id;
  const pane = useRoomPane(project?.id ?? null, size);
  const shown = project !== null && pane.open && !covered;
  const { set } = pane;
  const toggle = useCallback(() => {
    set(!shown);
    uncover();
  }, [set, shown, uncover]);
  return { project, shown, toggle, close: pane.close };
}

/** The room's header over the Coordinator's chat, with the button for the project's pane. */
export function FrameRoom({
  data,
  room,
  openBot,
  children,
}: {
  data: DotsData;
  room: ReturnType<typeof useFrameRoom>;
  openBot(botId: string): void;
  children: ReactNode;
}) {
  const { project, shown, toggle: togglePane } = room;
  const toggle = useMemo(
    () => <ProjectSettingsToggle open={shown} toggle={togglePane} />,
    [shown, togglePane],
  );
  // An ordinary Bot's chat keeps its place without a room around it.
  if (!project) return children;
  return (
    <BotsProjectRoom data={data} project={project} openBot={openBot} trailing={toggle} flush>
      {children}
    </BotsProjectRoom>
  );
}

export interface RoomPaneProps {
  data: DotsData;
  project: BotsProject;
  hosts: readonly { serverId: string; label: string; available?: boolean }[];
  showBot(botId: string): void;
  /** A Bot with its settings panel, at one part of it. */
  showBotPanel(botId: string, group?: SpecialistSettingsGroup): void;
  showRoutines(botId: string): void;
  openRoom(projectId: string): void;
  openChat(chat: DotChat): void;
  /** The chat of the Coordinator's that is shown beside the pane, if any. */
  shownDraftId: string | null;
  /** A chat listed here was archived or deleted: leave it if it is shown. */
  chatGone(dotId: string, draftId: string): void;
  showUpkeep: FrameBotSettingsInput["showUpkeep"];
  notify(message: string): void;
  /** Something the frame shows above the settings bar, such as Back to chat on a narrow window. */
  top?: ReactNode;
  close(): void;
}

type CoordinatorChatsProps = Omit<FrameBotSettingsInput, "active" | "compact">;

/** The Coordinator's chats, listed as a Bot's own settings list them. */
function CoordinatorChats(input: CoordinatorChatsProps) {
  const compact = useIsCompactFormFactor();
  const { actions } = useFrameBotSettings({ ...input, active: true, compact });
  const { data, dot, hosts, shownDraftId } = input;
  const chat = taskListChat(data.chats, dot.id, shownDraftId);
  const { openChat, deleteChat, archiveChat } = actions;
  if (!chat || !openChat) return null;
  const hostLabel = (serverId: string | null) =>
    hosts.find((host) => host.serverId === serverId)?.label ?? "Saved computer";
  return (
    <ConnectedBotChatList
      dot={dot}
      data={data}
      chat={chat}
      hostLabel={hostLabel}
      actions={{ openChat, deleteChat, archiveChat }}
      active
      compact={compact}
    />
  );
}

/** The Coordinator, once it has a chat on a computer: before that there is nothing to list. */
function listedCoordinator(data: DotsData, projectId: string): Dot | null {
  const dot = data.dots.find((row) => row.id === projectCoordinatorId(projectId));
  if (!dot) return null;
  const chat = taskListChat(data.chats, dot.id, null);
  return chat?.serverId && chat.agentId ? dot : null;
}

/** The project's pane. The project's Space opens over the room, and closing returns. */
export function RoomPane({
  data,
  project,
  hosts,
  showBot,
  showBotPanel,
  showRoutines,
  openRoom,
  openChat,
  shownDraftId,
  chatGone,
  showUpkeep,
  notify,
  top,
  close,
}: RoomPaneProps) {
  const { t } = useBotsStrings();
  const [spaceOpen, setSpaceOpen] = useState(false);
  const closeSpace = useCallback(() => setSpaceOpen(false), []);
  const openSpaceChat = useCallback(
    (chat: DotChat) => {
      setSpaceOpen(false);
      openChat(chat);
    },
    [openChat],
  );
  const actions = useProjectActions(data, openSpaceChat, showRoutines);
  const showSpace = useCallback((spaceId: string) => {
    repository.change((current) => ({
      ...current,
      selectedSpaceId: spaceId,
      selectedPageId: null,
    }));
    setSpaceOpen(true);
  }, []);
  const board = useMemo(
    () => ({
      actions,
      active: true,
      selectDot: showBot,
      editDot: showBotPanel,
      selectSpace: showSpace,
      openProject: showSpace,
      openProjectRoom: openRoom,
      spaceOpensOver: true,
    }),
    [actions, openRoom, showBot, showBotPanel, showSpace],
  );
  const header = useMemo(() => ({ title: t("Spaces") }), [t]);
  const coordinator = listedCoordinator(data, project.id);
  const chats = useMemo(
    () =>
      coordinator ? (
        <CoordinatorChats
          data={data}
          dot={coordinator}
          hosts={hosts}
          shownDraftId={shownDraftId}
          notify={notify}
          openChat={openChat}
          chatGone={chatGone}
          showRoutines={showRoutines}
          showUpkeep={showUpkeep}
        />
      ) : null,
    [chatGone, coordinator, data, hosts, notify, openChat, showRoutines, showUpkeep, shownDraftId],
  );
  return (
    <View style={styles.pane} testID="bots-next-room-pane">
      {top}
      <ProjectSidebar
        key={project.id}
        data={data}
        project={project}
        board={board}
        close={close}
        chats={chats}
      />
      {spaceOpen ? (
        <AdaptiveModalSheet
          visible
          onClose={closeSpace}
          header={header}
          desktopMaxWidth={960}
          desktopHeight="90%"
          snapPoints={SNAP_POINTS}
          testID="bots-next-room-space"
        >
          <SpacesPlace
            data={data}
            hosts={hosts}
            notify={notify}
            openChat={openSpaceChat}
            leave={closeSpace}
          />
        </AdaptiveModalSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  pane: { flex: 1, minHeight: 0, backgroundColor: botsColor(theme, "background") },
}));
