import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard } from "@/components/settings";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { formatTimeAgo } from "@/utils/time";
import { scrollAgentToMessage } from "../computer/message-scroll";
import type { DotsData } from "../model";
import { removeBookmark } from "./bookmarks";
import { styles } from "./fields";
import type { BotBookmark } from "./model";
import { botExtrasStore, useBotExtras } from "./store";

const SNAP_POINTS = ["90%"];
const SCROLL_TRIES = 20;
const SCROLL_WAIT_MS = 250;

/** The chat may still be opening, so ask it to scroll until it can. */
function scrollWhenOpen(bookmark: BotBookmark, tries: number): void {
  if (tries <= 0) return;
  setTimeout(() => {
    if (!scrollAgentToMessage(bookmark.serverId, bookmark.agentId, bookmark.messageId))
      scrollWhenOpen(bookmark, tries - 1);
  }, SCROLL_WAIT_MS);
}

/** The messages a person saved from one Bot's chats. */
export function SavedMessagesSheet({
  data,
  botId,
  onClose,
}: {
  data: DotsData;
  botId: string;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const bookmarks = useBotExtras().bookmarks.filter((entry) => entry.botId === botId);
  const show = useCallback(
    (bookmark: BotBookmark) => {
      const chat = data.chats.find(
        (row) => row.serverId === bookmark.serverId && row.agentId === bookmark.agentId,
      );
      if (!chat) return;
      onClose();
      router.push({
        pathname: "/dots",
        params: { specialist: chat.dotId, conversation: chat.draftId },
      });
      scrollWhenOpen(bookmark, SCROLL_TRIES);
    },
    [data.chats, onClose],
  );
  const remove = useCallback((bookmark: BotBookmark) => {
    void botExtrasStore
      .change((current) => removeBookmark(current, bookmark.id))
      .catch(() => undefined);
  }, []);
  const header = useMemo(() => ({ title: t("botExtras.saved.title") }), [t]);
  return (
    <AdaptiveModalSheet
      visible
      header={header}
      onClose={onClose}
      snapPoints={SNAP_POINTS}
      testID="bot-saved-sheet"
    >
      <View style={styles.body}>
        {bookmarks.length === 0 && <Text style={styles.note}>{t("botExtras.saved.empty")}</Text>}
        {bookmarks.length > 0 && (
          <SettingsCard>
            {bookmarks.map((bookmark) => (
              <SavedRow key={bookmark.id} bookmark={bookmark} show={show} remove={remove} />
            ))}
          </SettingsCard>
        )}
      </View>
    </AdaptiveModalSheet>
  );
}

function SavedRow({
  bookmark,
  show,
  remove,
}: {
  bookmark: BotBookmark;
  show(bookmark: BotBookmark): void;
  remove(bookmark: BotBookmark): void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => show(bookmark), [show, bookmark]);
  const drop = useCallback(() => remove(bookmark), [remove, bookmark]);
  return (
    <View style={row.entry} testID="bot-saved-row">
      <Text style={styles.note}>
        {t(`botExtras.saved.${bookmark.role}`)} · {formatTimeAgo(new Date(bookmark.at))}
      </Text>
      <Text style={styles.label} numberOfLines={4}>
        {bookmark.text}
      </Text>
      <View style={styles.actions}>
        <Button size="sm" variant="outline" onPress={open}>
          {t("botExtras.saved.open")}
        </Button>
        <Button size="sm" variant="ghost" onPress={drop}>
          {t("botExtras.delete")}
        </Button>
      </View>
    </View>
  );
}

const row = StyleSheet.create((theme) => ({
  entry: { padding: theme.spacing[4], gap: theme.spacing[2] },
}));
