// What Amble adds to Bots, kept in the new layout: Scheduled & activity, Memories & research, a
// live call with the shown Bot, and the way to Bots settings (runtime pause, where Bots run,
// sharing). They open from one button at the Bots column's foot. Each is the page the current
// layout shows, mounted on the same reads; nothing here asks a computer for anything new, grants
// anything or writes anything of its own.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { restoreDot } from "../actions";
import { BotsCallPanel } from "../call-panel";
import { dotsRepository } from "../device-store";
import { selectBotsLocation, type DotChat, type DotsData } from "../model";
import { BackupsPlace } from "./backups-place";
import { ProjectsPlace } from "./projects-place";
import { SpacesPlace } from "./spaces-place";
import { BotsUtilityPage } from "../utility-pages";
import { loadBotsMemories, loadBotsSchedules, PERSON_FACTS_PORT } from "../utility-pages/ports";
import type { DotsWorkspaceActions, SpecialistSettingsGroup } from "../dot-home";

export type AmbleTool = "activity" | "memories" | "spaces" | "projects" | "call" | "backups";

/** The rows of the list, in order; the call row only shows with a Bot in view. */
export function ambleToolRows(hasBot: boolean): readonly (AmbleTool | "settings" | "current")[] {
  return hasBot
    ? ["activity", "memories", "projects", "spaces", "call", "backups", "settings", "current"]
    : ["activity", "memories", "projects", "spaces", "backups", "settings", "current"];
}

/** A request to open one tool at a project, such as a project heading's settings. */
export type AmbleToolRequest = { tool: "projects" | "spaces"; key: number } & (
  | { tool: "projects"; projectId: string }
  | { tool: "spaces"; spaceId: string; pageId?: string }
);

export interface AmbleToolsProps {
  data: DotsData;
  /** The Bot the chat shows, for the call. */
  botId: string | null;
  /** Shows a Bot's chat, from a row of Scheduled & activity or Memories & research. */
  showBot(id: string): void;
  /** A Bot's own memory place, from a row of Memories & research. */
  showMemory(id: string): void;
  /** Bots settings: the computer's Bots page in Settings. */
  showBotsSettings(): void;
  /** The surfaces that stay in the current layout for now. */
  openInCurrent(): void;
  /** Shows a project's shared room. */
  openRoom(projectId: string): void;
  /** The computers Spaces can sync with. */
  hosts: readonly { serverId: string; label: string; available?: boolean }[];
  /** Shows a chat a page started in its Bot's place. */
  openChat(chat: DotChat): void;
  /** The Bot's settings panel, at one part of it. */
  showBotPanel(botId: string, group?: SpecialistSettingsGroup): void;
  /** One Bot's routines. */
  showRoutines(botId: string): void;
  /** Opens a tool at once, from outside the menu. */
  request?: AmbleToolRequest | null;
  /** Says something in the frame's notice row. */
  notify(message: string): void;
  /** Draws what opens these tools, in place of the one "Amble tools" button. */
  trigger?(open: AmbleToolOpeners): ReactNode;
}

export interface AmbleToolOpeners {
  /** The whole Amble tools menu. */
  menu(): void;
  activity(): void;
  memories(): void;
}

/** The caller's own openers, or else the one "Amble tools" button. */
function ToolsTrigger({
  trigger,
  openers,
}: {
  trigger: AmbleToolsProps["trigger"];
  openers: AmbleToolOpeners;
}) {
  const { t } = useBotsStrings();
  if (trigger) return trigger(openers);
  return (
    <Button variant="ghost" size="sm" onPress={openers.menu} testID="bots-next-open-amble-tools">
      {t("Amble tools")}
    </Button>
  );
}

/** Scheduled & activity and Memories & research read nothing from the workspace's actions. */
const NO_ACTIONS = {} as DotsWorkspaceActions;

export function AmbleTools({
  data,
  botId,
  showBot,
  showMemory,
  showBotsSettings,
  openInCurrent,
  openRoom,
  hosts,
  openChat,
  notify,
  showBotPanel,
  showRoutines,
  request = null,
  trigger,
}: AmbleToolsProps) {
  const { t } = useBotsStrings();
  const [menu, setMenu] = useState(false);
  const [tool, setTool] = useState<AmbleTool | null>(null);
  const latestData = useRef(data);
  latestData.current = data;
  const [settingsRequest, setSettingsRequest] = useState<string | null>(null);
  const requestKey = request?.key;
  const requestedProject = request?.tool === "projects" ? request.projectId : undefined;
  const requestedSpace = request?.tool === "spaces" ? request.spaceId : undefined;
  const requestedPage = request?.tool === "spaces" ? request.pageId : undefined;
  useEffect(() => {
    if (requestKey === undefined) return;
    if (requestedProject) {
      setMenu(false);
      setSettingsRequest(requestedProject);
      setTool("projects");
    } else if (requestedSpace) {
      // Only a Space or page this device holds opens; a link to anything else opens nothing.
      const location = { spaceId: requestedSpace, pageId: requestedPage };
      if (selectBotsLocation(latestData.current, location) === latestData.current) return;
      dotsRepository.change((current) => selectBotsLocation(current, location));
      setMenu(false);
      setTool("spaces");
    }
  }, [requestKey, requestedProject, requestedSpace, requestedPage]);
  const settingsHandled = useCallback(() => setSettingsRequest(null), []);
  const dot = botId ? (data.dots.find((row) => row.id === botId) ?? null) : null;
  const openMenu = useCallback(() => setMenu(true), []);
  const closeMenu = useCallback(() => setMenu(false), []);
  const closeTool = useCallback(() => setTool(null), []);
  const choose = useCallback(
    (next: AmbleTool) => () => {
      setMenu(false);
      setTool(next);
    },
    [],
  );
  const leaveTo = useCallback(
    (go: () => void) => () => {
      setMenu(false);
      go();
    },
    [],
  );
  const openBot = useCallback(
    (id: string) => {
      setTool(null);
      showBot(id);
    },
    [showBot],
  );
  const openMemories = useCallback(
    (id: string) => {
      setTool(null);
      showMemory(id);
    },
    [showMemory],
  );
  const restoreBot = useCallback((id: string) => {
    dotsRepository.change((current) => restoreDot(current, id));
  }, []);
  const header = useMemo(() => ({ title: t("Amble tools") }), [t]);
  const callHeader = useMemo(() => ({ title: t("Live call") }), [t]);
  const spacesHeader = useMemo(() => ({ title: t("Spaces") }), [t]);
  const backupsHeader = useMemo(() => ({ title: t("Backups, connections and advanced") }), [t]);
  const projectsHeader = useMemo(() => ({ title: t("Projects") }), [t]);
  // A project's settings, routines or shared room open in the place that shows them, so the sheet
  // leaves first.
  const openPanel = useCallback(
    (id: string, group?: SpecialistSettingsGroup) => {
      setTool(null);
      showBotPanel(id, group);
    },
    [showBotPanel],
  );
  const openRoutines = useCallback(
    (id: string) => {
      setTool(null);
      showRoutines(id);
    },
    [showRoutines],
  );
  const openShared = useCallback(
    (projectId: string) => {
      setTool(null);
      openRoom(projectId);
    },
    [openRoom],
  );
  const showSpace = useCallback((spaceId: string) => {
    dotsRepository.change((current) => ({
      ...current,
      selectedSpaceId: spaceId,
      selectedPageId: null,
    }));
    setTool("spaces");
  }, []);
  const openSpaceChat = useCallback(
    (chat: DotChat) => {
      setTool(null);
      openChat(chat);
    },
    [openChat],
  );
  const openers = useMemo<AmbleToolOpeners>(
    () => ({ menu: openMenu, activity: choose("activity"), memories: choose("memories") }),
    [openMenu, choose],
  );
  const labels: Record<AmbleTool | "settings" | "current", string> = {
    activity: t("Scheduled & activity"),
    memories: t("Memories & research"),
    call: dot ? t("Call {{name}}", { name: dot.name || t("Specialist") }) : t("Live call"),
    settings: t("Bots settings, runtime and sharing"),
    spaces: t("Spaces"),
    projects: t("Projects"),
    backups: t("Backups, connections and advanced"),
    current: t("More in the current layout"),
  };
  const run = (row: AmbleTool | "settings" | "current") => {
    if (row === "settings") return leaveTo(showBotsSettings);
    if (row === "current") return leaveTo(openInCurrent);
    return choose(row);
  };
  return (
    <>
      <ToolsTrigger trigger={trigger} openers={openers} />
      {menu ? (
        <AdaptiveModalSheet
          visible
          onClose={closeMenu}
          header={header}
          desktopMaxWidth={480}
          snapPoints={SNAP_POINTS}
          testID="bots-next-amble-tools"
        >
          <View style={styles.list}>
            {ambleToolRows(Boolean(dot)).map((row) => (
              <Button
                key={row}
                variant="ghost"
                onPress={run(row)}
                testID={`bots-next-amble-tool-${row}`}
              >
                {labels[row]}
              </Button>
            ))}
          </View>
        </AdaptiveModalSheet>
      ) : null}
      {tool === "activity" || tool === "memories" ? (
        <BotsUtilityPage
          kind={tool}
          data={data}
          actions={NO_ACTIONS}
          active
          back={closeTool}
          openBot={openBot}
          restoreBot={restoreBot}
          openMemories={openMemories}
          loadSchedules={loadBotsSchedules}
          loadMemories={loadBotsMemories}
          personFacts={PERSON_FACTS_PORT}
        />
      ) : null}
      {tool === "projects" ? (
        <AdaptiveModalSheet
          visible
          onClose={closeTool}
          header={projectsHeader}
          desktopMaxWidth={720}
          desktopHeight="90%"
          snapPoints={SNAP_POINTS}
          testID="bots-next-amble-projects"
        >
          <ProjectsPlace
            data={data}
            showBot={openBot}
            showBotPanel={openPanel}
            showRoutines={openRoutines}
            showSpace={showSpace}
            openChat={openSpaceChat}
            openRoom={openShared}
            settingsRequest={settingsRequest}
            settingsRequestHandled={settingsHandled}
          />
        </AdaptiveModalSheet>
      ) : null}
      {tool === "spaces" ? (
        <AdaptiveModalSheet
          visible
          onClose={closeTool}
          header={spacesHeader}
          desktopMaxWidth={960}
          desktopHeight="90%"
          snapPoints={SNAP_POINTS}
          testID="bots-next-amble-spaces"
        >
          <SpacesPlace
            data={data}
            hosts={hosts}
            notify={notify}
            openChat={openSpaceChat}
            close={closeTool}
          />
        </AdaptiveModalSheet>
      ) : null}
      {tool === "backups" ? (
        <AdaptiveModalSheet
          visible
          onClose={closeTool}
          header={backupsHeader}
          desktopMaxWidth={640}
          desktopHeight="90%"
          snapPoints={SNAP_POINTS}
          testID="bots-next-amble-backups"
        >
          <BackupsPlace
            data={data}
            hosts={hosts}
            notify={notify}
            showBotsSettings={showBotsSettings}
            close={closeTool}
          />
        </AdaptiveModalSheet>
      ) : null}
      {tool === "call" ? (
        <AdaptiveModalSheet
          visible
          onClose={closeTool}
          header={callHeader}
          desktopMaxWidth={560}
          desktopHeight="85%"
          snapPoints={SNAP_POINTS}
          testID="bots-next-amble-call"
        >
          <BotsCallPanel dot={dot} onClose={closeTool} />
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
}

const SNAP_POINTS = ["85%"];

const styles = StyleSheet.create((theme) => ({
  list: { width: "100%", alignItems: "stretch", gap: theme.spacing[1] },
}));
