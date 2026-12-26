// The tools of one Bot's chat beyond the chat itself: Save to Space, Skills & learning for this
// chat, and a Coordinator's room transcript. Each is Amble's own control or panel over its existing
// owner and host checks; this file only places them in the chat's header.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import BookOpen from "lucide-react-native/icons/book-open";
import ScrollText from "lucide-react-native/icons/scroll-text";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { hostDisplayName } from "@/hosts/host-display-name";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";
import { buildOpenProjectRoute } from "@/utils/host-routes";
import { BotsConversationExportControl } from "../conversation-export-control";
import { createBotsConversationExport } from "../conversation-export";
import { dotsRepository as repository } from "../device-store";
import type { SpecialistSettingsGroup } from "../dot-home";
import { supportsBotsPages } from "../host-pages";
import { buttonGlyph } from "../kit/components/icon";
import { useBotsStrings } from "../kit/strings";
import type { Dot, DotChat, DotsData } from "../model";
import { flushBotsPageBeforeLeaving } from "../page-sync";
import { coordinatedProject } from "../project-board/model";
import { BotsRoomTranscriptPanel } from "../project-room/room-transcript";
import {
  useRoomSharedAvailable,
  useRoomTranscriptAvailable,
} from "../project-room/transcript-access";
import { roomServerId } from "../project-room/transcript-model";
import { tx as roomText } from "../project-room/transcript-access";
import { framePageActions } from "./bot-removal";
import { KnowledgePlace } from "./knowledge-place";
import { SpacesPlace } from "./spaces-place";

const LearningIcon = buttonGlyph(BookOpen);
const TranscriptIcon = buttonGlyph(ScrollText);
const SNAP_POINTS = ["90%"];

export interface ChatToolsProps {
  data: DotsData;
  dot: Dot;
  /** The linked chat shown, or null before one exists. */
  chat: DotChat | null;
  showBotPanel(botId: string, group?: SpecialistSettingsGroup): void;
  openChat(chat: DotChat): void;
  /** Shows the Bot's empty start composer. Sends nothing. */
  startChat(): void;
}

/**
 * One export owner for the app session, so a page proposal being prepared, and its receipt, outlast
 * the chat that started it being switched away from and back.
 */
let shown: string | null = null;
let notify: (message: string) => void = () => undefined;
const exportModel = createBotsConversationExport({
  getData: () => repository.getSnapshot().data,
  online: (serverId) => isHostRuntimeConnected(getHostRuntimeStore().getSnapshot(serverId)),
  supports: supportsBotsPages,
  save: async () => {
    await repository.flush();
    if (repository.getSnapshot().status !== "saved") throw new Error("DOTS_SAVE_REQUIRED");
  },
  exportConversation: (chat, spaceId) => {
    const run = framePageActions(notify).exportConversation;
    if (!run) throw Error("BOT_PAGES_UNAVAILABLE");
    return run(chat, spaceId);
  },
  isCurrent: (chat) => shown === chat.draftId,
});

/** Save to Space for the shown chat: the button and, below the header, its receipt. */
export function useChatExport({
  data,
  dot,
  chat,
  showBotPanel,
  openChat,
  hideExportLabel,
}: Omit<ChatToolsProps, "startChat"> & { hideExportLabel?: boolean }) {
  const { t } = useBotsStrings();
  const toast = useOptionalToast();
  const shownDraftId = chat?.draftId ?? null;
  useEffect(() => {
    notify = (message) => toast?.show(message);
  }, [toast]);
  // A page proposal is only made for the chat still on screen.
  useEffect(() => {
    shown = shownDraftId;
    return () => {
      shown = null;
    };
  }, [shownDraftId]);
  const [spaceOpen, setSpaceOpen] = useState(false);
  const closeSpace = useCallback(() => setSpaceOpen(false), []);
  const hosts = useHosts();
  const hostIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const statuses = useHostRuntimeConnectionStatuses(hostIds);
  const spaceHosts = useMemo(
    () =>
      hosts.map((host) => ({
        serverId: host.serverId,
        label: hostDisplayName(host),
        available: statuses.get(host.serverId) === "online",
      })),
    [hosts, statuses],
  );
  const selectSpace = useCallback((spaceId: string) => {
    repository.change((current) => ({
      ...current,
      selectedSpaceId: spaceId,
      selectedPageId: null,
    }));
    setSpaceOpen(true);
  }, []);
  const manageSpaces = useCallback(() => showBotPanel(dot.id, "spaces"), [dot.id, showBotPanel]);
  const openLibrary = useCallback(() => {
    void flushBotsPageBeforeLeaving({
      flush: repository.flush,
      getSnapshot: repository.getSnapshot,
      isCurrent: () => true,
    }).then((saved) => {
      if (saved) router.push(buildOpenProjectRoute());
      else
        notify("Couldn't save your Bots changes yet. Your drafts are kept. Try again in a moment.");
      return undefined;
    });
  }, []);
  const openSpaceChat = useCallback(
    (next: DotChat) => {
      setSpaceOpen(false);
      openChat(next);
    },
    [openChat],
  );
  const header = useMemo(() => ({ title: t("Spaces") }), [t]);
  const computerName =
    spaceHosts.find((host) => host.serverId === chat?.serverId)?.label || t("Saved computer");
  const control = (
    part: "action" | "notice",
    options?: { showLabel?: boolean; hideLabel?: boolean },
  ): ReactNode =>
    chat ? (
      <BotsConversationExportControl
        model={exportModel}
        chat={chat}
        computerName={computerName}
        active
        part={part}
        manageSpaces={manageSpaces}
        selectSpace={selectSpace}
        openLibrary={openLibrary}
        showLabel={options?.showLabel}
        hideLabel={options?.hideLabel}
      />
    ) : null;
  const space = spaceOpen ? (
    <AdaptiveModalSheet
      visible
      onClose={closeSpace}
      header={header}
      showCloseButton={false}
      desktopMaxWidth={960}
      desktopHeight="90%"
      snapPoints={SNAP_POINTS}
      testID="bots-next-export-space"
    >
      <SpacesPlace
        data={data}
        hosts={spaceHosts}
        notify={notify}
        openChat={openSpaceChat}
        leave={closeSpace}
      />
    </AdaptiveModalSheet>
  ) : null;
  return {
    action: control("action", { hideLabel: hideExportLabel }),
    menuAction: control("action", { showLabel: true }),
    notice: control("notice"),
    space,
  };
}

/** Save to Space (`action`), Skills & learning and the room transcript, in the chat's header. */
export function ChatHeaderTools({
  action,
  data,
  dot,
  chat,
  startChat,
  showLabels = false,
}: Pick<ChatToolsProps, "data" | "dot" | "chat" | "startChat"> & {
  action: ReactNode;
  showLabels?: boolean;
}) {
  return (
    <>
      {action}
      <ChatLearningButton
        key={chat?.draftId}
        data={data}
        dot={dot}
        chat={chat}
        startChat={startChat}
        showLabel={showLabels}
      />
      <RoomTranscriptButton key={dot.id} data={data} dot={dot} showLabel={showLabels} />
    </>
  );
}

/** Skills & learning for the shown chat: review captured work and prepare a reusable skill. */
function ChatLearningButton({
  data,
  dot,
  chat,
  startChat,
  showLabel = false,
}: Pick<ChatToolsProps, "data" | "dot" | "chat" | "startChat"> & { showLabel?: boolean }) {
  const { t } = useBotsStrings();
  const toast = useOptionalToast();
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const say = useCallback((message: string) => toast?.show(message), [toast]);
  const start = useCallback(() => {
    setOpen(false);
    startChat();
  }, [startChat]);
  const header = useMemo(() => ({ title: t("Skills & learning") }), [t]);
  if (!chat) return null;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        leftIcon={LearningIcon}
        onPress={show}
        accessibilityLabel={t("Skills & learning")}
        testID="bot-learn-skill"
      >
        {showLabel ? t("Skills & learning") : undefined}
      </Button>
      {open ? (
        <AdaptiveModalSheet
          visible
          onClose={close}
          header={header}
          desktopMaxWidth={720}
          desktopHeight="90%"
          snapPoints={SNAP_POINTS}
          testID="bots-next-chat-learning"
        >
          <View style={styles.sheet}>
            <KnowledgePlace
              data={data}
              bot={dot}
              chat={chat}
              tab="learning"
              close={close}
              notify={say}
              startChat={start}
            />
          </View>
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
}

/** A Coordinator's room transcript; absent for any other Bot and where the computer refuses it. */
function RoomTranscriptButton({
  data,
  dot,
  showLabel = false,
}: Pick<ChatToolsProps, "data" | "dot"> & { showLabel?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const project = coordinatedProject(data, dot.id);
  const serverId = project ? roomServerId(data, project) : null;
  const available = useRoomTranscriptAvailable(serverId);
  const shared = useRoomSharedAvailable(serverId);
  const label = shared ? roomText(t, "viewShared") : roomText(t, "viewTranscript");
  const header = useMemo(() => ({ title: label }), [label]);
  if (!project || !serverId || (!available && !shared)) return null;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        leftIcon={TranscriptIcon}
        onPress={show}
        accessibilityLabel={label}
        testID="bot-header-transcript"
      >
        {showLabel ? label : undefined}
      </Button>
      {open ? (
        <AdaptiveModalSheet
          visible
          onClose={close}
          header={header}
          desktopMaxWidth={820}
          desktopHeight="90%"
          snapPoints={SNAP_POINTS}
          testID="bot-panel-transcript"
        >
          <BotsRoomTranscriptPanel data={data} dotId={dot.id} active />
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create(() => ({ sheet: { minHeight: 480 } }));
