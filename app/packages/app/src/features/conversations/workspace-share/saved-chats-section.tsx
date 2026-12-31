import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { takePendingLink, useOpenJoinedChat } from "./intake";
import { JoinSharedChatModal } from "./join-modal";
import { SavedChatRow } from "./saved-chat-row";
import { sharedChatStyles as shared } from "./styles";
import { useSavedSharedChats } from "./use-saved-chats";

/**
 * The Chats section of the Shared page. Chats joined by link are saved on this device, not on a
 * computer, so the list needs no connected computer. It loads apart from the apps below it.
 */
export function SharedChatsSection() {
  const { t } = useTranslation();
  const { chats, loaded, failed, reload, remove } = useSavedSharedChats();
  const openChat = useOpenJoinedChat();
  // A pasted link opens the join dialog with it filled in.
  const [arrival] = useState(takePendingLink);
  const [joinOpen, setJoinOpen] = useState(arrival !== null);
  const [joinLink, setJoinLink] = useState(arrival ?? "");
  const openJoin = useCallback(() => setJoinOpen(true), []);
  const closeJoin = useCallback(() => {
    setJoinOpen(false);
    setJoinLink("");
  }, []);
  const retry = useCallback(() => void reload(), [reload]);
  const joined = useCallback(
    (chat: Parameters<typeof openChat>[0]) => {
      setJoinOpen(false);
      void reload();
      openChat(chat);
    },
    [openChat, reload],
  );

  return (
    <View style={shared.content} testID="shared-chats">
      <Text accessibilityRole="header" style={shared.label}>
        {t("sharedChat.sectionTitle")}
      </Text>
      {!loaded ? (
        <Text style={shared.body} testID="shared-chats-loading">
          {t("sharedChat.loading")}
        </Text>
      ) : null}
      {loaded && failed ? (
        <View style={[settingsStyles.card, shared.card]} accessibilityRole="alert">
          <Text style={shared.error} testID="shared-chats-error">
            {t("sharedChat.loadError")}
          </Text>
          <Button variant="outline" onPress={retry} testID="shared-chats-retry">
            {t("sharedChat.retry")}
          </Button>
        </View>
      ) : null}
      {loaded && !failed && chats.length === 0 ? (
        <View style={[settingsStyles.card, shared.card]}>
          <Text style={shared.body} testID="shared-chats-empty">
            {t("sharedChat.empty")}
          </Text>
        </View>
      ) : null}
      {chats.map((chat) => (
        <SavedChatRow key={chat.shareId} chat={chat} onOpen={openChat} onRemove={remove} />
      ))}
      <Button variant="outline" onPress={openJoin} testID="shared-chats-join">
        {t("sharedChat.joinOption")}
      </Button>
      <JoinSharedChatModal
        visible={joinOpen}
        initialLink={joinLink}
        onClose={closeJoin}
        onJoined={joined}
      />
    </View>
  );
}
