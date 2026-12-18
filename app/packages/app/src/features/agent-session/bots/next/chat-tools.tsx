// The tools of one Bot's chat beyond the chat itself: Save to Space, Skills & learning for this
// chat, and a Coordinator's room transcript. Each is Amble's own control or panel over its existing
// owner and host checks; this file only places them in the chat's header.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { router } from "expo-router";
import { BookOpen, ScrollText } from "lucide-react-native";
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

/** Save to Space for the shown chat: the button, its always-mounted sheet host, and its receipt. */
export function useChatExport({
  data,
  dot,
  chat,
  showBotPanel,
  openChat,
  hideExportLabel,
  onMenuOpen,
  menuRowStyle,
}: Omit<ChatToolsProps, "startChat"> & {
  hideExportLabel?: boolean;
  onMenuOpen?: () => void;
  menuRowStyle?: StyleProp<ViewStyle>;
}) {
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
    options?: {
      showLabel?: boolean;
      hideLabel?: boolean;
      dialogOnly?: boolean;
      renderDialog?: boolean;
      onBeforeOpen?: () => void;
      size?: "sm" | "md";
      style?: StyleProp<ViewStyle>;
    },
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
        dialogOnly={options?.dialogOnly}
        renderDialog={options?.renderDialog}
        onBeforeOpen={options?.onBeforeOpen}
        size={options?.size}
        style={options?.style}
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
        close={closeSpace}
      />
    </AdaptiveModalSheet>
  ) : null;
  return {
    action: control("action", { hideLabel: hideExportLabel, renderDialog: false }),
    menuAction: control("action", {
      showLabel: true,
      renderDialog: false,
      onBeforeOpen: onMenuOpen,
      size: "md",
      style: menuRowStyle,
    }),
    // The sheet lives beside the chat, not inside another sheet's portal, so it can present over it.
    dialog: control("action", { dialogOnly: true }),
    notice: control("notice"),
    space,
  };
}

/** Save to Space, Skills & learning and the room transcript, as actions in a chat's header or menu. */
export function ChatHeaderTools({
  action,
  data,
  dot,
  chat,
  showLabels = false,
  size = "sm",
  rowStyle,
  onOpenLearning,
  onOpenTranscript,
}: Pick<ChatToolsProps, "data" | "dot" | "chat"> & {
  action: ReactNode;
  showLabels?: boolean;
  /** Control size for the buttons; menu rows pass `md`. */
  size?: "sm" | "md";
  /** Row layout override, used to align menu rows with the sheet's left rail. */
  rowStyle?: StyleProp<ViewStyle>;
  onOpenLearning(): void;
  onOpenTranscript(): void;
}) {
  return (
    <>
      {action}
      <ChatLearningButton
        chat={chat}
        showLabel={showLabels}
        size={size}
        style={rowStyle}
        onPress={onOpenLearning}
      />
      <ChatTranscriptButton
        data={data}
        dot={dot}
        showLabel={showLabels}
        size={size}
        style={rowStyle}
        onPress={onOpenTranscript}
      />
    </>
  );
}

/** Skills & learning for the shown chat: review captured work and prepare a reusable skill. */
export function ChatLearningButton({
  chat,
  showLabel = false,
  size = "sm",
  style,
  onPress,
}: {
  chat: DotChat | null;
  showLabel?: boolean;
  size?: "sm" | "md";
  style?: StyleProp<ViewStyle>;
  onPress(): void;
}) {
  const { t } = useBotsStrings();
  if (!chat) return null;
  return (
    <Button
      size={size}
      variant="ghost"
      style={style}
      leftIcon={LearningIcon}
      onPress={onPress}
      accessibilityLabel={t("Skills & learning")}
      testID="bot-learn-skill"
    >
      {showLabel ? t("Skills & learning") : undefined}
    </Button>
  );
}

/** The Skills & learning sheet, hosted by the chat so it is not presented from inside another sheet. */
export function ChatLearningSheet({
  visible,
  onClose,
  data,
  dot,
  chat,
  startChat,
}: Pick<ChatToolsProps, "data" | "dot" | "chat" | "startChat"> & {
  visible: boolean;
  onClose(): void;
}) {
  const { t } = useBotsStrings();
  const toast = useOptionalToast();
  const say = useCallback((message: string) => toast?.show(message), [toast]);
  const start = useCallback(() => {
    onClose();
    startChat();
  }, [onClose, startChat]);
  const header = useMemo(() => ({ title: t("Skills & learning") }), [t]);
  if (!visible || !chat) return null;
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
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
          close={onClose}
          notify={say}
          startChat={start}
        />
      </View>
    </AdaptiveModalSheet>
  );
}

/** A Coordinator's room transcript, with the name and availability its button and sheet share. */
export function useRoomTranscript(data: DotsData, dot: Dot) {
  const { t } = useTranslation();
  const project = coordinatedProject(data, dot.id);
  const serverId = project ? roomServerId(data, project) : null;
  const available = useRoomTranscriptAvailable(serverId);
  const shared = useRoomSharedAvailable(serverId);
  const label = shared ? roomText(t, "viewShared") : roomText(t, "viewTranscript");
  return { project, serverId, visible: available || shared, label };
}

/** A Coordinator's room transcript; absent for any other Bot and where the computer refuses it. */
export function ChatTranscriptButton({
  data,
  dot,
  showLabel = false,
  size = "sm",
  style,
  onPress,
}: Pick<ChatToolsProps, "data" | "dot"> & {
  showLabel?: boolean;
  size?: "sm" | "md";
  style?: StyleProp<ViewStyle>;
  onPress(): void;
}) {
  const { project, serverId, visible, label } = useRoomTranscript(data, dot);
  if (!project || !serverId || !visible) return null;
  return (
    <Button
      size={size}
      variant="ghost"
      style={style}
      leftIcon={TranscriptIcon}
      onPress={onPress}
      accessibilityLabel={label}
      testID="bot-header-transcript"
    >
      {showLabel ? label : undefined}
    </Button>
  );
}

/** The room transcript sheet, hosted by the chat so it is not presented from inside another sheet. */
export function ChatTranscriptSheet({
  visible,
  onClose,
  data,
  dot,
}: Pick<ChatToolsProps, "data" | "dot"> & {
  visible: boolean;
  onClose(): void;
}) {
  const transcript = useRoomTranscript(data, dot);
  const header = useMemo(() => ({ title: transcript.label }), [transcript.label]);
  if (!visible || !transcript.project || !transcript.serverId || !transcript.visible) return null;
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      desktopMaxWidth={820}
      desktopHeight="90%"
      snapPoints={SNAP_POINTS}
      testID="bot-panel-transcript"
    >
      <BotsRoomTranscriptPanel data={data} dotId={dot.id} active />
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create(() => ({ sheet: { minHeight: 480 } }));
