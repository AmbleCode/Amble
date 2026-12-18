import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { liveChats } from "./guest-ports";
import { takePendingLink, useOpenJoinedChat } from "./intake";
import { JoinSharedChatModal } from "./join-modal";
import { SavedChatRow } from "./saved-chat-row";
import type { SavedSharedChat } from "./saved-chats";
import { SharedChatView } from "./shared-chat-view";
import { sharedChatStyles as shared } from "./styles";
import { useLiveChats } from "./use-live-chats";
import { useSavedSharedChats } from "./use-saved-chats";

/**
 * Everything a guest can reach: the chats they joined by link, and one chat at a time. It uses no
 * paired computer and offers no host, agent, file or terminal navigation.
 */
export function SharedChatScreen() {
  const { chat } = useLocalSearchParams<{ chat?: string }>();
  const live = useLiveChats();
  useEffect(() => {
    void liveChats.start();
  }, []);
  const open = live.chats.find((entry) => entry.shareId === chat);
  // A chat that ends or is left drops out of the list, and the screen with it.
  if (open) return <SharedChatView key={open.shareId} shareId={open.shareId} state={open.state} />;
  return <SharedChatList />;
}

/** Joining by link, and the chats already joined. */
function SharedChatList() {
  const { t } = useTranslation();
  const router = useRouter();
  const { chats, reload, remove } = useSavedSharedChats();
  const live = useLiveChats();
  const openChat = useOpenJoinedChat();
  // A pasted link opens the join dialog with it.
  const [arrival] = useState(takePendingLink);
  const [joinOpen, setJoinOpen] = useState(arrival !== null);
  const [joinLink, setJoinLink] = useState(arrival ?? "");

  // A chat that just ended is no longer saved.
  useEffect(() => {
    void reload();
  }, [live.chats.length, reload]);

  const openJoin = useCallback(() => setJoinOpen(true), []);
  const closeJoin = useCallback(() => {
    setJoinOpen(false);
    setJoinLink("");
  }, []);
  const joined = useCallback(
    (saved: SavedSharedChat) => {
      setJoinOpen(false);
      void reload();
      openChat(saved);
    },
    [openChat, reload],
  );
  const leave = useCallback(
    () => (router.canGoBack() ? router.back() : router.replace("/")),
    [router],
  );

  return (
    <ScrollView contentContainerStyle={styles.screen} testID="shared-chat-screen">
      <View style={styles.header}>
        <Text style={shared.label}>{t("sharedChat.guestTitle")}</Text>
        <Button size="sm" variant="ghost" onPress={leave}>
          {t("sharedChat.back")}
        </Button>
      </View>
      <Button onPress={openJoin} testID="shared-chat-join-open">
        {t("sharedChat.joinOption")}
      </Button>
      <JoinSharedChatModal
        visible={joinOpen}
        initialLink={joinLink}
        onClose={closeJoin}
        onJoined={joined}
      />
      {chats.length > 0 ? <Text style={shared.label}>{t("sharedChat.saved")}</Text> : null}
      {chats.map((chat) => (
        <SavedChatRow key={chat.shareId} chat={chat} onOpen={openChat} onRemove={remove} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    gap: theme.spacing[4],
    padding: theme.spacing[6],
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  header: { flexDirection: "row", justifyContent: "space-between", gap: theme.spacing[3] },
}));
