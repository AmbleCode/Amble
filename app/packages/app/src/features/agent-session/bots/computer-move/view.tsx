// The computer selector in a Bot's chat header, and the lines that say what a move carries. The
// list is the one Bot settings use.
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Monitor from "lucide-react-native/icons/monitor";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { BotComputerList, type BotComputerChoice } from "../computer-list";
import { Text } from "../kit/components";

export function ChatComputerSelector({
  hosts,
  serverId,
  disabled,
  onSelect,
}: {
  hosts: readonly BotComputerChoice[];
  serverId: string;
  disabled: boolean;
  onSelect(serverId: string): void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const choose = useCallback(
    (id: string) => {
      setOpen(false);
      if (id !== serverId) onSelect(id);
    },
    [onSelect, serverId],
  );
  const header = useMemo(() => ({ title: t("Computer") }), [t]);
  const label = hosts.find((host) => host.serverId === serverId)?.label ?? t("Choose a computer");
  return (
    <View style={styles.header}>
      <Button
        size="sm"
        variant="ghost"
        leftIcon={Monitor}
        onPress={show}
        disabled={disabled}
        numberOfLines={1}
        style={styles.headerTrigger}
        textStyle={styles.headerTriggerText}
        accessibilityLabel={t("Computer: {{name}}", { name: label })}
        testID="bot-chat-computer"
      >
        {label}
      </Button>
      {open ? (
        <AdaptiveModalSheet visible onClose={close} header={header} desktopMaxWidth={420}>
          <BotComputerList hosts={hosts} selectedServerId={serverId} onSelect={choose} />
        </AdaptiveModalSheet>
      ) : null}
    </View>
  );
}

/** Shown from the moment another computer is picked until the chat exists there. */
export function ComputerMoveNotice({
  from,
  to,
  onStay,
}: {
  from: string;
  to: string;
  onStay(): void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.notice} testID="bot-chat-computer-move">
      <Text variant="heading">{t("Continue this chat on {{to}}", { to })}</Text>
      <Text tone="muted">
        {t("Earlier messages go along as context for the Bot, with your first message.")}
      </Text>
      <Text tone="muted">
        {t("Files and the Bot's memories on {{from}} don't move. {{from}} keeps its copy.", {
          from,
        })}
      </Text>
      <View style={styles.actions}>
        <Button size="sm" variant="outline" onPress={onStay} testID="bot-chat-computer-stay">
          {t("Stay on {{from}}", { from })}
        </Button>
      </View>
    </View>
  );
}

export function ComputerMoveProblemLine({ message }: { message: string }) {
  return (
    <Text tone="muted" accessibilityRole="alert" style={styles.problem}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    minWidth: 0,
  },
  headerTrigger: { flexShrink: 1, minWidth: 0, maxWidth: "100%" },
  headerTriggerText: { flexShrink: 1, minWidth: 0 },
  notice: {
    gap: theme.spacing[1],
    margin: theme.spacing[3],
    padding: theme.spacing[3],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  actions: { flexDirection: "row", paddingTop: theme.spacing[1] },
  problem: { paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[2] },
}));
