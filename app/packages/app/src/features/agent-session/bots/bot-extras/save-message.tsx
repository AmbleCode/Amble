import Bookmark from "lucide-react-native/icons/bookmark";
import BookmarkCheck from "lucide-react-native/icons/bookmark-check";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { generateDraftId } from "@/stores/draft-keys";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { dotsRepository } from "../device-store";
import { findBookmark, toggleBookmark } from "./bookmarks";
import { botExtrasStore, useBotExtras } from "./store";

interface SaveTarget {
  serverId: string;
  agentId: string;
  draftId: string;
}

const SaveMessageContext = createContext<SaveTarget | null>(null);

/** Offers "save" on the messages of one Bot chat. Other chats have no such button. */
export function SaveMessagesProvider({
  serverId,
  agentId,
  draftId,
  children,
}: {
  serverId: string;
  agentId: string | null;
  draftId: string;
  children: ReactNode;
}) {
  const value = useMemo(
    () => (agentId ? { serverId, agentId, draftId } : null),
    [serverId, agentId, draftId],
  );
  return <SaveMessageContext.Provider value={value}>{children}</SaveMessageContext.Provider>;
}

interface SaveMessageButtonProps {
  messageId: string | undefined;
  role: "you" | "bot";
  getContent(): string;
  containerStyle?: StyleProp<ViewStyle>;
}

export function SaveMessageButton(props: SaveMessageButtonProps) {
  const target = useContext(SaveMessageContext);
  if (!target || !props.messageId) return null;
  return <SaveButton {...props} messageId={props.messageId} target={target} />;
}

const ThemedBookmark = withUnistyles(Bookmark);
const ThemedBookmarkCheck = withUnistyles(BookmarkCheck);
const muted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foreground = (theme: Theme) => ({ color: theme.colors.foreground });

function SaveButton({
  messageId,
  role,
  getContent,
  containerStyle,
  target,
}: SaveMessageButtonProps & { messageId: string; target: SaveTarget }) {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  const saved = findBookmark(useBotExtras(), { ...target, messageId }) !== undefined;
  const press = useCallback(() => {
    const botId = dotsRepository
      .getSnapshot()
      .data.chats.find((chat) => chat.draftId === target.draftId)?.dotId;
    if (!botId) return;
    botExtrasStore
      .change((current) =>
        toggleBookmark(current, {
          id: generateDraftId(),
          botId,
          serverId: target.serverId,
          agentId: target.agentId,
          messageId,
          role,
          text: getContent(),
          at: Date.now(),
        }),
      )
      .catch(() => toast?.error(t("botExtras.saveFailed")));
  }, [target, messageId, role, getContent, t, toast]);
  const Icon = saved ? ThemedBookmarkCheck : ThemedBookmark;
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={saved ? t("botExtras.saved.unsave") : t("botExtras.saved.save")}
      aria-selected={saved}
      onPress={press}
      hitSlop={8}
      style={[styles.button, containerStyle]}
      testID={`bot-save-message-${role}`}
    >
      <Icon size={ICON_SIZE.sm} uniProps={saved ? foreground : muted} />
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  button: { padding: theme.spacing[1] },
}));
