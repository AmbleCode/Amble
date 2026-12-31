import { memo, useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useOpenAgentLink } from "@/subagents/opener";
import { tx } from "../review-delegate";
import { dismissTagReceipt, useTagReceipts, type TagReceipt } from "./composer-tags";
import type { TagSource } from "./targets";

const Receipt = memo(function Receipt({
  serverId,
  agentId,
  receipt,
}: TagSource & { receipt: TagReceipt }) {
  const { t } = useTranslation();
  const openAgentLink = useOpenAgentLink();
  const open = useCallback(
    () => openAgentLink({ serverId: receipt.serverId, agentId: receipt.agentId }),
    [openAgentLink, receipt],
  );
  const dismiss = useCallback(
    () => dismissTagReceipt({ serverId, agentId }, receipt.id),
    [serverId, agentId, receipt.id],
  );
  return (
    <View
      style={styles.card}
      testID={receipt.via === "delegate" ? "handoff-receipt" : "tag-receipt"}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {receipt.via === "delegate"
            ? tx(t, "handedOffTo", { name: receipt.name })
            : t("Sent to {{name}}", { name: receipt.name })}
        </Text>
        <PressHighlight
          accessibilityRole="link"
          onPress={open}
          hitSlop={8}
          testID={receipt.via === "delegate" ? "handoff-open-chat" : "tag-open-chat"}
        >
          <Text style={styles.link}>{tx(t, "openChat")}</Text>
        </PressHighlight>
        <PressHighlight accessibilityRole="button" onPress={dismiss} hitSlop={8}>
          <Text style={styles.muted}>{t("Dismiss")}</Text>
        </PressHighlight>
      </View>
      <Text style={styles.message} numberOfLines={2}>
        {receipt.text}
      </Text>
      {receipt.busy && <Text style={styles.muted}>{t("Queued behind the current turn")}</Text>}
    </View>
  );
});

/** What was handed to another Bot or tagged out of this chat, with a way to follow each message. */
export function TagReceipts({ serverId, agentId }: TagSource) {
  const receipts = useTagReceipts({ serverId, agentId });
  if (!receipts?.length) return null;
  return (
    <>
      {receipts.map((receipt) => (
        <Receipt key={receipt.id} serverId={serverId} agentId={agentId} receipt={receipt} />
      ))}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[1],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  title: { flex: 1, minWidth: 0, color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  link: { color: theme.colors.accentBright, fontSize: theme.fontSize.sm },
  message: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
