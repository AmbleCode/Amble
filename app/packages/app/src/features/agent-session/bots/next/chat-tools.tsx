// The tools of one Bot's chat beyond the chat itself: Skills & learning for this chat, and a
// Coordinator's room transcript. Each is Amble's own control or panel over its existing
// owner and host checks; this file only places them in the chat's header.
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import BookOpen from "lucide-react-native/icons/book-open";
import ScrollText from "lucide-react-native/icons/scroll-text";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useOptionalToast } from "@/contexts/toast-api-context";
import type { SpecialistSettingsGroup } from "../dot-home";
import { buttonGlyph } from "../kit/components/icon";
import { useBotsStrings } from "../kit/strings";
import type { Dot, DotChat, DotsData } from "../model";
import { coordinatedProject } from "../project-board/model";
import { BotsRoomTranscriptPanel } from "../project-room/room-transcript";
import {
  useRoomSharedAvailable,
  useRoomTranscriptAvailable,
} from "../project-room/transcript-access";
import { roomServerId } from "../project-room/transcript-model";
import { tx as roomText } from "../project-room/transcript-access";
import { KnowledgePlace } from "./knowledge-place";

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

/** Skills & learning and the room transcript, in the chat's header. */
export function ChatHeaderTools({
  data,
  dot,
  chat,
  startChat,
  showLabels = false,
}: Pick<ChatToolsProps, "data" | "dot" | "chat" | "startChat"> & {
  showLabels?: boolean;
}) {
  return (
    <>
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
