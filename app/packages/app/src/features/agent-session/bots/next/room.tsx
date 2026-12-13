// A project's shared room in the new Bots layout. The chat is the Coordinator's, under the room's
// header, and the project's own pane (settings, pages, what its Bots' check-ins say needs the
// person) sits beside it on a wide window and takes its place on a narrower one. Every part is the
// one the current layout mounts, so opening a room adds nobody to a project and grants nothing.
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { addPage } from "../actions";
import { dotsRepository as repository } from "../device-store";
import type { SpecialistSettingsGroup } from "../dot-home";
import { coordinatedProject } from "../project-board/model";
import { useBotsStrings } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import { selectBotsLocation, type BotsProject, type DotChat, type DotsData } from "../model";
import { BotsProjectRoom, ProjectSettingsToggle, ProjectSidebar } from "../project-room";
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
  notify(message: string): void;
  close(): void;
}

/** The project's pane. A page or the project's Space opens over the room, and closing returns. */
export function RoomPane({
  data,
  project,
  hosts,
  showBot,
  showBotPanel,
  showRoutines,
  openRoom,
  openChat,
  notify,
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
  const spaceId = project.spaceId;
  const openPage = useCallback(
    (pageId: string) => {
      if (!spaceId) return;
      repository.change((current) => selectBotsLocation(current, { spaceId, pageId }));
      setSpaceOpen(true);
    },
    [spaceId],
  );
  const newPage = useCallback(() => {
    if (!spaceId) return;
    const id = actions.createId();
    const created = actions.change((current) =>
      addPage(
        { ...current, selectedProjectId: project.id, selectedSpaceId: spaceId },
        id,
        spaceId,
        null,
        Date.now(),
      ),
    );
    if (created) setSpaceOpen(true);
  }, [actions, project.id, spaceId]);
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
  return (
    <View style={styles.pane} testID="bots-next-room-pane">
      <ProjectSidebar
        key={project.id}
        data={data}
        project={project}
        board={board}
        openPage={openPage}
        newPage={newPage}
        close={close}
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
            close={closeSpace}
          />
        </AdaptiveModalSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  pane: { flex: 1, minHeight: 0, backgroundColor: botsColor(theme, "background") },
}));
