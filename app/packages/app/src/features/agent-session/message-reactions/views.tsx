import {
  MESSAGE_REACTION_EMOJI,
  type MessageReactionEmoji,
} from "@getpaseo/protocol/message-reactions";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import SmilePlus from "lucide-react-native/icons/face-slightly-smiling-plus";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { personReaction, reactionChips, type ReactionChip } from "./model";
import { useChatReactions } from "./provider";

const ThemedSmilePlus = withUnistyles(SmilePlus);
const foreground = (theme: Theme) => ({ color: theme.colors.foreground });
const muted = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const NAMES: Record<MessageReactionEmoji, string> = {
  "👍": "thumbsUp",
  "👎": "thumbsDown",
  "❤️": "heart",
  "😂": "laugh",
  "😮": "surprised",
  "😢": "sad",
};

/** Under one of the agent's replies: the React menu and any reactions on it. */
export function ReplyReactions({ messageId }: { messageId: string | undefined }) {
  const { t } = useTranslation();
  const chat = useChatReactions();
  const chips = useMemo(
    () => (chat && messageId ? reactionChips(chat.reactions, messageId) : []),
    [chat, messageId],
  );
  if (!chat || !messageId) return null;
  const mine = personReaction(chat.reactions, messageId);
  const react = chat.react;
  return (
    <View style={styles.row}>
      {react ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            accessibilityLabel={t("reactions.react")}
            accessibilityRole="button"
            style={styles.trigger}
            testID="reply-react-trigger"
          >
            {({ hovered, open }) => (
              <ThemedSmilePlus
                size={ICON_SIZE.sm}
                uniProps={hovered || open ? foreground : muted}
              />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" minWidth={180} side="top" testID="reply-react-menu">
            {MESSAGE_REACTION_EMOJI.map((emoji) => (
              <Choice
                key={emoji}
                emoji={emoji}
                chosen={mine === emoji}
                messageId={messageId}
                react={react}
              />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {chips.map((chip) => (
        <Chip key={chip.emoji} chip={chip} messageId={messageId} react={react} />
      ))}
    </View>
  );
}

/** Under a message the person sent: the agent's reaction back. */
export function SentMessageReactions({ messageId }: { messageId: string | undefined }) {
  const chat = useChatReactions();
  if (!chat || !messageId) return null;
  const chips = reactionChips(chat.reactions, messageId);
  if (chips.length === 0) return null;
  return (
    <View style={styles.sent}>
      {chips.map((chip) => (
        <Chip key={chip.emoji} chip={chip} messageId={messageId} react={null} />
      ))}
    </View>
  );
}

type ReactHandler = (messageId: string, emoji: string | null) => void;

function Choice({
  emoji,
  chosen,
  messageId,
  react,
}: {
  emoji: MessageReactionEmoji;
  chosen: boolean;
  messageId: string;
  react: ReactHandler;
}) {
  const { t } = useTranslation();
  const toggle = useCallback(
    () => react(messageId, chosen ? null : emoji),
    [react, messageId, chosen, emoji],
  );
  return (
    <DropdownMenuCheckboxItem
      checked={chosen}
      closeOnSelect
      onToggle={toggle}
      testID={`reply-react-${NAMES[emoji]}`}
    >
      {`${emoji}  ${t(`reactions.names.${NAMES[emoji]}`)}`}
    </DropdownMenuCheckboxItem>
  );
}

function Chip({
  chip,
  messageId,
  react,
}: {
  chip: ReactionChip;
  messageId: string;
  react: ReactHandler | null;
}) {
  const { t } = useTranslation();
  const labels = [
    chip.mine ? t("reactions.yours", { emoji: chip.emoji }) : null,
    chip.theirs ? t("reactions.agents", { emoji: chip.emoji }) : null,
  ].filter(Boolean);
  // Only the person's own reaction is theirs to take back.
  const takeBack = useCallback(() => react?.(messageId, null), [react, messageId]);
  const style = chip.mine ? [styles.chip, styles.chipMine] : styles.chip;
  const words = (
    <Text style={styles.chipText}>
      {chip.count > 1 ? `${chip.emoji} ${chip.count}` : chip.emoji}
    </Text>
  );
  if (!chip.mine || !react) {
    return (
      <View accessible accessibilityLabel={labels.join(". ")} style={style} testID="reaction-chip">
        {words}
      </View>
    );
  }
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={labels.join(". ")}
      accessibilityHint={t("reactions.remove")}
      onPress={takeBack}
      style={style}
      highlightStyle={styles.chipPressed}
      testID="reaction-chip"
    >
      {words}
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  trigger: { padding: theme.spacing[1], alignItems: "center", justifyContent: "center" },
  sent: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    alignSelf: "center",
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingBottom: theme.spacing[1],
  },
  chip: {
    minHeight: 24,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  chipMine: { borderColor: theme.colors.accent },
  chipPressed: { backgroundColor: theme.colors.surface2 },
  chipText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
