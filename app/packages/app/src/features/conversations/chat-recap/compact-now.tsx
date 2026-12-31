import { useCallback } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useAgentCommandsQuery } from "@/hooks/use-agent-commands-query";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

/** Sends `/compact` for this chat, or says that its provider cannot. */
export function CompactNow({ serverId, agentId }: { serverId: string; agentId: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const { commands, isLoading, isError } = useAgentCommandsQuery({ serverId, agentId });
  const compact = useCallback(() => {
    void client?.sendAgentMessage(agentId, "/compact");
  }, [client, agentId]);
  if (isLoading || isError) return null;
  if (!commands.some((command) => command.name === "compact")) {
    return <Text style={styles.note}>{t("chatRecapCompact.cannotCompact")}</Text>;
  }
  return (
    <Button variant="secondary" size="sm" onPress={compact} testID="context-compact-now">
      {t("chatRecapCompact.compactNow")}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
