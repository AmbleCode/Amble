// Connects the joined chats when the app starts, and says so when a share ends. An unsent message
// is offered for copying, so that it does not disappear with the chat.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import * as Clipboard from "expo-clipboard";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useToast } from "@/contexts/toast-api-context";
import { liveChats } from "./guest-ports";
import type { EndedChat } from "./live-chats";
import { sharedChatStyles as shared } from "./styles";
import { useLiveChats } from "./use-live-chats";

export function SharedChatsHost() {
  const { t } = useTranslation();
  const toast = useToast();
  const { ended } = useLiveChats();
  useEffect(() => {
    void liveChats.start();
  }, []);
  // A chat with nothing unsent needs no answer, so it is only mentioned.
  const quiet = ended.find((chat) => !chat.draft);
  useEffect(() => {
    if (!quiet) return;
    toast.show(t("sharedChat.endedToast", { title: quiet.title }));
    liveChats.dismiss(quiet.shareId);
  }, [quiet, t, toast]);
  const kept = ended.find((chat) => chat.draft);
  return kept ? <UnsentSheet key={kept.shareId} chat={kept} /> : null;
}

function UnsentSheet({ chat }: { chat: EndedChat }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const header = useMemo<SheetHeader>(
    () => ({ title: t(chat.expired ? "sharedChat.expiredTitle" : "sharedChat.endedTitle") }),
    [chat.expired, t],
  );
  const copy = useCallback(async () => {
    await Clipboard.setStringAsync(chat.draft);
    setCopied(true);
  }, [chat.draft]);
  const close = useCallback(() => liveChats.dismiss(chat.shareId), [chat.shareId]);
  return (
    <AdaptiveModalSheet header={header} visible onClose={close} testID="shared-chat-unsent">
      <Text style={shared.body}>{t("sharedChat.draftKept", { title: chat.title })}</Text>
      <Text selectable style={shared.code} testID="shared-chat-unsent-text">
        {chat.draft}
      </Text>
      <Button onPress={copy}>
        {t(copied ? "sharedChat.draftCopied" : "sharedChat.copyDraft")}
      </Button>
    </AdaptiveModalSheet>
  );
}
