// One row of a shared chat as a guest sees it, drawn with the standard chat's own messages, tool
// calls and to-dos. Which rows exist and what they hold follows bendavid/paseo-collab
// bc58ca1bdd (guest/convert.ts; MIT License, Copyright (c) 2026 Josh Bendavid), modified for Amble.
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import { AssistantMessage, TodoListCard, ToolCall, UserMessage } from "@/components/message";
import { sharedChatStyles as shared } from "./styles";
import { toolDetail } from "./tool-detail";

/** `me` is the name this guest appears as; `id` keeps a row's open state. */
export function GuestRow({ item, me, id }: { item: GuestItem; me: string; id: string }) {
  const { t } = useTranslation();
  switch (item.type) {
    case "user_message": {
      // The computer names guests' messages; the owner's own have no sender.
      let who = item.sender ?? t("sharedChat.owner");
      if (item.sender && item.sender === me) who = t("sharedChat.you");
      return (
        <View>
          <Text style={styles.sender}>{who}</Text>
          {/* No time is sent to guests, so none is shown. */}
          <UserMessage itemId={id} message={item.text} timestamp={0} />
        </View>
      );
    }
    case "assistant_message":
      return (
        <AssistantMessage
          untrusted
          occurrenceKey={id}
          message={item.text}
          timestamp={0}
          phase="complete"
        />
      );
    case "reasoning":
      return <ToolCall itemId={id} toolName="thinking" args={item.text} status="completed" />;
    case "tool":
      return (
        <View testID="shared-chat-tool">
          <ToolCall
            itemId={id}
            toolName={item.name}
            status={item.status}
            error={item.error}
            detail={toolDetail(item.detail, t("sharedChat.truncated"))}
          />
        </View>
      );
    case "todo":
      return (
        <TodoListCard items={item.items} activity={{ type: "created", count: item.items.length }} />
      );
    case "notice":
      return (
        <Text
          selectable
          style={item.level === "info" ? shared.body : shared.error}
          accessibilityRole={item.level === "error" ? "alert" : undefined}
        >
          {item.message}
        </Text>
      );
    default:
      // A kind from a newer computer.
      return null;
  }
}

const styles = StyleSheet.create((theme) => ({
  sender: {
    alignSelf: "flex-end",
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
}));
