// Home in the Bots layout (`DESIGN.md` §2, §5): one centred page (`../bots-overview/panel.tsx`) with
// every Bot as a picture tile under its project, the team chats, the message box and what needs
// the person. Beside the selector it takes the chat's place; on a phone it is the Bots tab. Needs you,
// the shared screen, takes the page's place when the person asks for it or a notification does.
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import { useCallback, useMemo, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/utils/confirm-dialog";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { assignProjectBot } from "../actions";
import { BotsOverview } from "../bots-overview";
import { HandoffRecoveryBoard } from "../handoff-recovery";
import { dotsRepository as repository } from "../device-store";
import { buttonGlyph } from "../kit/components/icon";
import { useBotsStrings } from "../kit/strings";
import { botsColor } from "../kit/tokens";
import { BotMentionProvider } from "../mentions";
import type { BotMentionRouter } from "../mentions/context";
import type { DotsData } from "../model";
import type { BotsNavigationTools } from "../navigation";
import { moveBotsProject } from "../project-headings/model";
import { useNeedsYouCount } from "./answer-in-chat";
import { HiddenBots } from "./hidden-bots";
import { chooseReportsHost } from "./host-binding";
import { startGroup } from "./new-group";
import { useDeviceRoster } from "./selector";
import { BotsRosterConnectionNotice } from "./roster-notice";

const BACK = buttonGlyph(ArrowLeft);

export interface BotsHomePageProps {
  data: DotsData;
  hostId: string | null;
  /** The host's first list of agents has not arrived yet. */
  loading?: boolean;
  /** Opens a Bot's chat. */
  showBot(botId: string): void;
  /** Opens a Bot beside its chat, with its settings. */
  editBot(botId: string): void;
  continueTo(botId: string, text: string): void;
  newBot(): void;
  /** Opens a team's chat. */
  openRoom(projectId: string): void;
  /** Opens a project's settings. */
  editProject(projectId: string): void;
  /** Opens the Needs you screen. */
  openNeedsYou(): void;
  notify(message: string): void;
  /** Where no selector stands beside the page: its tools and the hidden Bots follow the page. */
  alone?: boolean;
  tools?: BotsNavigationTools;
}

/** The reports inbox outlasts its computer going offline; the rest of Home does not follow it. */
function useReportsHost(data: DotsData, hostId: string | null): string | null {
  const hosts = useHosts();
  const hostIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const connections = useHostRuntimeConnectionStatuses(hostIds);
  return chooseReportsHost(
    data,
    hostIds.map((id) => ({ serverId: id, online: connections.get(id) === "online" })),
    hostId,
  );
}

/** The Bots home page itself, scrolling. */
export function BotsHomePage({
  data,
  hostId,
  loading = false,
  showBot,
  editBot,
  continueTo,
  newBot,
  openRoom,
  editProject,
  openNeedsYou,
  notify,
  alone = false,
  tools,
}: BotsHomePageProps) {
  const { t } = useBotsStrings();
  const known = Boolean(hostId) && !loading;
  const reportsHostId = useReportsHost(data, hostId);
  const { pinned, hidden } = useDeviceRoster(Boolean(hostId));
  const waiting = useNeedsYouCount(known);
  const approvals = useMemo(
    () => ({ count: waiting, open: openNeedsYou }),
    [openNeedsYou, waiting],
  );
  const bots = useMemo(() => data.dots.map((dot) => ({ id: dot.id, name: dot.name })), [data.dots]);
  const router = useMemo<BotMentionRouter>(() => ({ bots, route: continueTo }), [bots, continueTo]);
  const assignProject = useCallback(
    (botId: string, projectId: string, assigned: boolean) => {
      try {
        repository.change((current) => assignProjectBot(current, projectId, botId, assigned));
      } catch {
        notify(t("Could not change this Bot's projects. Nothing changed. DOTS_PROJECT_UNSAVED"));
      }
    },
    [notify, t],
  );
  const moveProject = useCallback(
    (projectId: string, step: -1 | 1, shown: readonly string[]) =>
      void repository.change((current) => moveBotsProject(current, projectId, step, shown)),
    [],
  );
  const startGroupChat = useCallback(
    (botIds: readonly string[]) => {
      // The same Bots already have a team chat: it is opened, not made a second time.
      const existing = data.projects?.find(
        (project) =>
          project.dotIds.length === botIds.length &&
          botIds.every((id) => project.dotIds.includes(id)),
      );
      try {
        openRoom(existing?.id ?? startGroup(botIds));
      } catch {
        notify(t("Could not start this group. Nothing changed. DOTS_GROUP_UNSAVED"));
      }
    },
    [data.projects, openRoom, notify, t],
  );
  const mergeBots = useCallback(
    (source: string, target: string) => {
      const nameOf = (id: string) =>
        data.dots.find((dot) => dot.id === id)?.name.trim() || t("Unnamed bot");
      // A drop is easy to make by accident, and a group stays until its project is removed.
      void confirmDialog({
        title: t("New group"),
        message: t("Start a group with {{first}} and {{second}}?", {
          first: nameOf(target),
          second: nameOf(source),
        }),
        confirmLabel: t("Start group"),
        cancelLabel: t("Cancel"),
      }).then((confirmed) => {
        if (confirmed) startGroupChat([target, source]);
        return undefined;
      });
    },
    [data.dots, startGroupChat, t],
  );
  const footer = useMemo(
    () => (alone ? <HiddenBots enabled={Boolean(hostId)} notify={notify} /> : null),
    [alone, hostId, notify],
  );
  const handoffs = useMemo(
    () => <HandoffRecoveryBoard serverId={hostId} active={known} />,
    [hostId, known],
  );
  return (
    <ScrollView
      style={styles.fill}
      keyboardShouldPersistTaps="handled"
      testID="bots-next-home-page"
    >
      {alone && !hostId ? (
        <View style={styles.notice}>
          <BotsRosterConnectionNotice data={data} />
        </View>
      ) : null}
      <BotMentionProvider router={router}>
        <BotsOverview
          data={data}
          hostId={reportsHostId}
          selectDot={showBot}
          editDot={editBot}
          assignProject={assignProject}
          newDot={newBot}
          openProject={openRoom}
          moveProject={moveProject}
          editProject={editProject}
          pinned={pinned}
          hidden={hidden}
          known={known}
          approvals={approvals}
          handoffs={handoffs}
          tools={tools}
          footer={footer}
          startGroup={startGroupChat}
          mergeBots={mergeBots}
        />
      </BotMentionProvider>
    </ScrollView>
  );
}

export interface BotsHomeProps extends BotsHomePageProps {
  /** Goes back to the chat that was open; absent when none was. */
  onClose?: () => void;
  /** The Needs you screen while it is asked for, in the page's place. */
  needsYou?: ReactNode;
  closeNeedsYou(): void;
}

/** Home in the chat's place. */
export function BotsHome({ onClose, needsYou, closeNeedsYou, ...page }: BotsHomeProps) {
  const { t } = useBotsStrings();
  return (
    <View style={styles.root} testID="bots-next-home">
      {needsYou || onClose ? (
        <View style={styles.bar}>
          <Button
            size="sm"
            variant="ghost"
            leftIcon={BACK}
            onPress={needsYou ? closeNeedsYou : onClose}
          >
            {needsYou ? t("Bots") : t("Back to chat")}
          </Button>
        </View>
      ) : null}
      {needsYou ? (
        <View style={styles.column} testID="bots-next-needs-you">
          {needsYou}
        </View>
      ) : (
        <BotsHomePage {...page} />
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  /** The Needs you screen is a reading surface: it sits in the 720 column (`DESIGN.md` §3). */
  column: { flex: 1, minHeight: 0, width: "100%", maxWidth: 720, alignSelf: "center" },
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  notice: { paddingHorizontal: theme.spacing[6], paddingTop: theme.spacing[4] },
}));
