import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import type { SavedSharedChat } from "./saved-chats";
import { sharedChatStyles as shared } from "./styles";

/** One saved shared chat with Open and Remove, and an ended or expired note. */
export function SavedChatRow({
  chat,
  onOpen,
  onRemove,
}: {
  chat: SavedSharedChat;
  onOpen: (chat: SavedSharedChat) => void;
  onRemove: (shareId: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpen(chat), [chat, onOpen]);
  const remove = useCallback(() => void onRemove(chat.shareId), [chat.shareId, onRemove]);
  let note = chat.workspaceLabel;
  if (chat.ended === "expired") note = t("sharedChat.expiredTitle");
  if (chat.ended === "ended") note = t("sharedChat.endedTitle");
  return (
    <View style={[settingsStyles.card, shared.card]} testID={`saved-shared-chat-${chat.shareId}`}>
      <Text style={shared.label}>{chat.title}</Text>
      <Text style={shared.body}>{note}</Text>
      <View style={shared.actions}>
        <Button size="sm" onPress={open} testID={`saved-shared-chat-open-${chat.shareId}`}>
          {t("sharedChat.open")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onPress={remove}
          testID={`saved-shared-chat-remove-${chat.shareId}`}
        >
          {t("sharedChat.remove")}
        </Button>
      </View>
    </View>
  );
}
