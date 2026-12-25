import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { takePendingLink, useOpenJoinedChat } from "./intake";
import { JoinSharedChatModal } from "./join-modal";
import { SavedChatRow } from "./saved-chat-row";
import { sharedChatStyles as shared } from "./styles";
import { useSavedSharedChats } from "./use-saved-chats";

/**
 * Settings > This device > Shared chats. Chats joined by link are saved on this device, not on a
 * computer, so the list needs no connected computer.
 */
export function SharedChatsSettingsSection() {
  const { t } = useTranslation();
  const { chats, loaded, reload, remove } = useSavedSharedChats();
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
  const joined = useCallback(
    (chat: Parameters<typeof openChat>[0]) => {
      setJoinOpen(false);
      void reload();
      openChat(chat);
    },
    [openChat, reload],
  );

  return (
    <SettingsSection
      title={t("sharedChat.sectionTitle")}
      heading={false}
      testID="settings-shared-chats"
    >
      {loaded && chats.length === 0 ? (
        <View style={[settingsStyles.card, shared.card]}>
          <Text style={shared.body} testID="settings-shared-chats-empty">
            {t("sharedChat.empty")}
          </Text>
        </View>
      ) : null}
      {chats.map((chat) => (
        <SavedChatRow key={chat.shareId} chat={chat} onOpen={openChat} onRemove={remove} />
      ))}
      <Button variant="outline" onPress={openJoin} testID="settings-shared-chats-join">
        {t("sharedChat.joinOption")}
      </Button>
      <JoinSharedChatModal
        visible={joinOpen}
        initialLink={joinLink}
        onClose={closeJoin}
        onJoined={joined}
      />
    </SettingsSection>
  );
}
