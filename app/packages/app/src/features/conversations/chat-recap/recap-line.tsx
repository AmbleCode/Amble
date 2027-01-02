import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useSessionStore } from "@/stores/session-store";

/** The host's note about the last turn. People see it; the agent never does. */
export function ChatRecapLine({ serverId, agentId }: { serverId: string; agentId: string }) {
  const { t } = useTranslation();
  const recap = useSessionStore((state) => state.sessions[serverId]?.agents.get(agentId)?.recap);
  if (!recap) return null;
  const parts = [
    `${t("chatRecapCompact.goal")}: ${recap.goal}`,
    `${t("chatRecapCompact.done")}: ${recap.done}`,
    ...(recap.next ? [`${t("chatRecapCompact.next")}: ${recap.next}`] : []),
  ];
  return (
    <View style={styles.line} testID="chat-recap">
      <Text style={styles.text}>{parts.join(" · ")}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  line: { paddingHorizontal: theme.spacing[4], paddingBottom: theme.spacing[1] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
