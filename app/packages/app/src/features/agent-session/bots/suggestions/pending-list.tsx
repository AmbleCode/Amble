// Everything a Bot suggested that still waits, on the Memories and Skills pages. A safety net for
// suggestions with no chat card to show them (an older conversation, a removed chat): review stays
// in the chat, so the main action here is Open in chat. Dismiss is for what has no chat left.
import { useCallback } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useBotsKnowledgeText } from "../knowledge/strings";
import type { BotSuggestion } from "./model";
import { styles } from "./styles";

export interface BotsPendingListProps {
  items: readonly BotSuggestion[];
  botName: string;
  disabled?: boolean;
  /** The title of the chat that proposed it, when this device knows it. */
  chatTitle?(agentId: string): string | undefined;
  /** Only when the chat that proposed it can be opened from here. */
  onOpenChat?(item: BotSuggestion): void;
  /** False for a suggestion whose chat is not on this device. */
  canOpenChat?(item: BotSuggestion): boolean;
  onDismiss(item: BotSuggestion): void;
}

export function BotsPendingList({
  items,
  botName,
  disabled,
  chatTitle,
  onOpenChat,
  canOpenChat,
  onDismiss,
}: BotsPendingListProps) {
  const k = useBotsKnowledgeText();
  if (!items.length) return null;
  return (
    <View style={styles.body} testID="bot-pending-suggestions">
      <Text accessibilityRole="header" style={styles.title}>
        {k("pendingTitle", { count: items.length })}
      </Text>
      {items.map((item) => (
        <PendingRow
          key={item.key}
          item={item}
          botName={botName}
          disabled={disabled}
          chatName={item.chatAgentId ? chatTitle?.(item.chatAgentId) : undefined}
          onOpenChat={onOpenChat && (canOpenChat?.(item) ?? true) ? onOpenChat : undefined}
          onDismiss={onDismiss}
        />
      ))}
    </View>
  );
}

function PendingRow({
  item,
  botName,
  disabled,
  chatName,
  onOpenChat,
  onDismiss,
}: {
  item: BotSuggestion;
  botName: string;
  disabled?: boolean;
  chatName?: string;
  onOpenChat?(item: BotSuggestion): void;
  onDismiss(item: BotSuggestion): void;
}) {
  const k = useBotsKnowledgeText();
  const open = useCallback(() => onOpenChat?.(item), [onOpenChat, item]);
  const dismiss = useCallback(() => onDismiss(item), [onDismiss, item]);
  return (
    <View style={styles.pendingRow} testID="bot-pending-suggestion">
      <View style={styles.row}>
        <StatusBadge
          label={item.kind === "memory" ? k("kindMemory") : k("kindSkill")}
          variant="muted"
          size="xs"
        />
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
      </View>
      <Text style={styles.muted} numberOfLines={1}>
        {chatName
          ? k("suggestFromChatNamed", {
              chat: chatName,
              time: new Date(item.createdAt).toLocaleString(),
            })
          : `${botName} · ${new Date(item.createdAt).toLocaleString()}`}
      </Text>
      <View style={styles.actions}>
        <Button size="sm" variant="ghost" disabled={disabled} onPress={dismiss}>
          {k("suggestDismiss")}
        </Button>
        {onOpenChat && (
          <Button size="sm" disabled={disabled} onPress={open}>
            {k("pendingOpenChat")}
          </Button>
        )}
      </View>
    </View>
  );
}
