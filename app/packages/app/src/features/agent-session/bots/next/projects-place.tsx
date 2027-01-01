// Projects in the new Bots layout: each project with its Bots, Spaces and settings, and the Tasks
// overview that shows what each Bot's responsibilities are doing. It is Amble's own project board
// (the one Bots has always mounted) over the same device Bots store and the same project
// actions, so a project is made, edited, assigned and removed exactly as before. Opening a Bot,
// its settings, its routines or a Space goes to the place Bots already has for it.
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { TeamMap } from "../bot-extras/team-map";
import { generateDraftId } from "@/stores/draft-keys";
import { confirmDialog } from "@/utils/confirm-dialog";
import { dotsRepository as repository } from "../device-store";
import type { DotsWorkspaceActions, SpecialistSettingsGroup } from "../dot-home";
import { botsColor } from "../kit/tokens";
import type { BotsProject, DotChat, DotsData } from "../model";
import { ProjectBoard } from "../project-board";
import { BotsProjectTaskOverview } from "../task-overview";

export interface ProjectsPlaceProps {
  data: DotsData;
  /** Shows a Bot's chat. */
  showBot(botId: string): void;
  /** The Bot's settings panel, at one part of it. */
  showBotPanel(botId: string, group?: SpecialistSettingsGroup): void;
  /** The routines of one Bot. */
  showRoutines(botId: string): void;
  /** A Space of a project, in the Spaces place. */
  showSpace(spaceId: string): void;
  /** Shows a chat in its Bot's place. */
  openChat(chat: DotChat): void;
  /** Shows a project's shared room. */
  openRoom(projectId: string): void;
  /** Opens this project's settings once, as a project heading's menu asks. */
  settingsRequest?: string | null;
  settingsRequestHandled?(): void;
}

const noChat = () => undefined;
const noComposer = () => null;

/** What the project board and a project's settings may do, over the device Bots store. */
export function useProjectActions(
  data: DotsData,
  openChat: (chat: DotChat) => void,
  showRoutines: (botId: string) => void,
): DotsWorkspaceActions {
  const openTasks = useCallback(
    (_kind: "responsibilities", dotId: string) => showRoutines(dotId),
    [showRoutines],
  );
  return useMemo<DotsWorkspaceActions>(
    () => ({
      change: repository.change,
      createId: generateDraftId,
      confirm: confirmDialog,
      openChat,
      // The project board starts no page chats and draws no composer.
      prepareChat: noChat,
      renderComposer: noComposer,
      responsibilities: showRoutines,
      renderProjectTasks: (project: BotsProject, active: boolean): ReactNode => (
        <BotsProjectTaskOverview
          key={project.id}
          project={project}
          data={data}
          active={active}
          openPanel={openTasks}
        />
      ),
    }),
    [data, openChat, openTasks, showRoutines],
  );
}

export function ProjectsPlace({
  data,
  showBot,
  showBotPanel,
  showRoutines,
  showSpace,
  openChat,
  openRoom,
  settingsRequest,
  settingsRequestHandled,
}: ProjectsPlaceProps) {
  const actions = useProjectActions(data, openChat, showRoutines);
  const { t } = useTranslation();
  const [mapping, setMapping] = useState(false);
  const showMap = useCallback(() => setMapping(true), []);
  const hideMap = useCallback(() => setMapping(false), []);
  return (
    <View style={local.root} testID="bots-next-projects">
      {!!data.projects?.length && (
        <View style={local.tools}>
          <Button size="sm" variant="ghost" onPress={showMap} testID="bot-team-map-open">
            {t("botExtras.teamMap.title")}
          </Button>
        </View>
      )}
      {mapping && <TeamMap data={data} openBot={showBot} openRoom={openRoom} onClose={hideMap} />}
      <ProjectBoard
        data={data}
        actions={actions}
        active
        selectDot={showBot}
        editDot={showBotPanel}
        selectSpace={showSpace}
        openProject={showSpace}
        openProjectRoom={openRoom}
        settingsRequest={settingsRequest}
        settingsRequestHandled={settingsRequestHandled}
      />
    </View>
  );
}

const local = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  tools: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: theme.spacing[3] },
}));
