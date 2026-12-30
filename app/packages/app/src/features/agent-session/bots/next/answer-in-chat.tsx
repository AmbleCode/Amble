// What waits on the person but is answered in its chat, beside the shared Needs you screen. That
// screen draws an answer box under every question and Allow once under every approval, so a
// question with choices, several questions at once, or an approval the host gave no Allow once is
// listed here instead: what was asked, and a way to the Bot whose chat asks it. Nothing here
// answers anything.
import { useCallback, useMemo } from "react";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { PressHighlight } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { BotFace, Icon, Text } from "../kit/components";
import { router } from "../kit/compat/expo-router";
import { botsColor } from "../kit/tokens";
import type { ApprovalInbox } from "../seams/barrel";
import { queries } from "../seams/queries";
import { useLoad } from "../upstream/base/mobile/src/use-load";
import { useWaitingCount } from "../upstream/base/mobile/src/waiting-count";

interface ChatItem {
  id: string;
  botId: string;
  text: string;
}

/** The inbox's items answered in their chat, approvals first, as the shared screen orders them. */
export function itemsInChat(inbox: ApprovalInbox | undefined): ChatItem[] {
  if (!inbox) return [];
  return [
    ...inbox.inChat.requests.map((request) => ({
      id: request.id,
      botId: request.action.botId,
      // The host's own words for what it will do (`seams/api/approvals.ts`).
      text: String((request.action.args as { summary?: unknown } | undefined)?.summary ?? ""),
    })),
    ...inbox.inChat.questions.map((question) => ({
      id: question.id,
      botId: question.botId,
      text: question.question,
    })),
  ];
}

/**
 * How many things wait on the person: what the Needs you screen answers (its own count, the
 * Bots tab's badge) and what is answered in its chat. Both read the same inbox.
 */
export function useNeedsYouCount(enabled: boolean): number {
  const shared = useWaitingCount(enabled);
  const inbox = useLoad(queries.approvalInbox(), enabled);
  if (!enabled) return 0;
  return shared + itemsInChat(inbox.data).length;
}

/**
 * Whether everything waiting is answered in its chat: the shared Needs you screen has read and has
 * nothing of its own to list, which it would show as nothing needing the person.
 */
export function useSharedNeedsYou(enabled: boolean, hostedCount = 0): { only: boolean } {
  const inbox = useLoad(queries.approvalInbox(), enabled);
  const items = useLoad(queries.checkIns(), enabled);
  const tasks = useLoad(queries.waitingTasks(), enabled);
  const shared = useWaitingCount(enabled);
  const read = Boolean(inbox.data && items.data && tasks.data);
  return { only: read && shared === 0 && itemsInChat(inbox.data).length + hostedCount > 0 };
}

/** The items answered in their chat, each opening the Bot whose chat asks it. */
export function AnswerInChat({ enabled }: { enabled: boolean }) {
  const { t } = useBotsStrings();
  const inbox = useLoad(queries.approvalInbox(), enabled);
  const bots = useLoad(queries.bots(), enabled);
  const items = useMemo(() => itemsInChat(inbox.data), [inbox.data]);
  const names = useMemo(
    () => new Map((bots.data ?? []).map((bot) => [bot.id, bot.name])),
    [bots.data],
  );
  if (items.length === 0) return null;
  return (
    <View style={styles.root} testID="bots-next-answer-in-chat">
      {items.map((item) => (
        <ChatRow
          key={item.id}
          item={item}
          name={names.get(item.botId) ?? t("A Bot")}
          known={names.has(item.botId)}
        />
      ))}
    </View>
  );
}

function ChatRow({ item, name, known }: { item: ChatItem; name: string; known: boolean }) {
  const { t } = useBotsStrings();
  const open = useCallback(
    () => router.push({ pathname: "/bot", params: { botId: item.botId } }),
    [item.botId],
  );
  return (
    <PressHighlight
      style={styles.row}
      onPress={open}
      disabled={!known}
      accessibilityRole={known ? "button" : undefined}
      accessibilityLabel={known ? t("Open {{name}}", { name }) : undefined}
      testID={`bots-next-answer-in-chat-${item.id}`}
    >
      <BotFace seed={item.botId || item.id} name={name} size={40} />
      <View style={styles.words}>
        <Text variant="caption" tone="muted">
          {t("{{name}} asks", { name })}
        </Text>
        <Text variant="label">{item.text}</Text>
        <Text tone="muted">{t("Answer this in its chat.")}</Text>
      </View>
      {known ? <Icon icon={ChevronRight} size={16} color="foreground" /> : null}
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  row: {
    flexDirection: "row",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[4],
  },
  words: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
}));
